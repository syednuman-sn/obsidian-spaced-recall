import { parseSideKey } from '../cards/blockIds';
import type { CardIndex } from '../cards/cardIndex';
import type { CardSide, IndexedCard } from '../cards/types';
import type { CardPhase } from '../scheduling/cardScheduler';
import { localDay } from '../scheduling/days';
import type { GradeChoice, ReviewScheduler } from '../scheduling/reviewScheduler';
import type { SpacedRecallSettings } from '../settings';
import type { ReviewRating } from '../storage/events';
import { Outlook, Snapshot } from './outlook';
import { Candidate, keepSidesApart } from './queue';
import { EVERYTHING, ReviewScope } from './scope';

/** Longer than this, the user was probably away, so it would spoil the statistics. */
const MAX_ANSWER_MS = 60_000;

/** The card side being asked. */
export interface SessionCard {
	key: string;
	side: CardSide;
	card: IndexedCard;
	phase: CardPhase;
}

/** A grade that `undo` can take back. */
interface GivenGrade {
	key: string;
	/** The ID of its log entry. */
	entry: string;
	durationMs: number;
	early: boolean;
}

/**
 * One sitting of reviews. It holds no queue: the next card is chosen from the
 * schedule each time, so edits, new cards, changed decks and reviews synced
 * from other devices count at once.
 */
export class ReviewSession {
	current: SessionCard | null = null;
	revealed = false;
	scope: ReviewScope = EVERYTHING;
	/** Grades given since the session started. */
	private given: GivenGrade[] = [];
	/** True while going on with cards that need not come up today. */
	private early = false;
	private startedAt = 0;
	private shownAt = 0;
	/** The card answered last. Its other side should not come right after it. */
	private lastBlockId: string | null = null;
	private saving = false;
	private outlook: Outlook;

	constructor(
		private readonly index: CardIndex,
		private readonly scheduler: ReviewScheduler,
		private readonly settings: () => SpacedRecallSettings,
		private readonly clock: () => number = () => Date.now(),
	) {
		this.outlook = this.look();
	}

	/** How many grades were given since the session started. */
	get reviewed(): number {
		return this.given.length;
	}

	get canUndo(): boolean {
		return this.given.length > 0;
	}

	/** Starts a session about `scope` and moves to its first card, or to none when nothing is left for now. */
	start(scope: ReviewScope = EVERYTHING): void {
		this.scope = scope;
		this.startedAt = this.clock();
		this.given = [];
		this.early = false;
		this.advance();
	}

	/** Goes on with the cards that `rest` says are left. */
	continueEarly(): void {
		this.early = true;
		this.advance();
	}

	reveal(): void {
		if (this.current) this.revealed = true;
	}

	choices(): GradeChoice[] {
		return this.current ? this.scheduler.options(this.current.key) : [];
	}

	/**
	 * Records a grade and moves on. Returns false, doing nothing, before the
	 * answer is shown or while another grade is being saved. If saving fails it
	 * throws and stays on the card.
	 */
	async grade(rating: ReviewRating): Promise<boolean> {
		const { current, early } = this;
		if (!current || !this.revealed || this.saving) return false;
		const { key } = current;
		const durationMs = Math.min(this.clock() - this.shownAt, MAX_ANSWER_MS);
		const entry = await this.save(() => this.scheduler.grade(key, rating, durationMs));
		this.given.push({ key, entry, durationMs, early });
		this.lastBlockId = current.card.blockId;
		this.advance();
		return true;
	}

	/**
	 * Takes back the last grade and goes back to its card, with the answer
	 * shown. Returns false, doing nothing, if there is none or another one is
	 * being saved. If saving fails it throws and stays where it was.
	 */
	async undo(): Promise<boolean> {
		const last = this.given[this.given.length - 1];
		if (!last || this.saving) return false;
		await this.save(() => this.scheduler.undo(last.key, last.entry));
		this.given.pop();
		this.early = last.early;
		const card = this.lookFor(last.key);
		if (card) {
			this.current = toSessionCard(card);
			this.revealed = true;
			this.shownAt = this.clock() - last.durationMs;
		} else {
			this.advance();
		}
		return true;
	}

	/**
	 * Catches up with changed notes, settings and reviews from other devices.
	 * The card on screen stays for as long as it would still come up. Returns
	 * whether there is something different to show.
	 */
	refresh(): boolean {
		if (this.saving) return false;
		const before = this.current;
		const now = this.lookFor(before?.key);
		if (!before || !now) {
			this.advance();
			return before !== null || this.current !== null;
		}
		this.current = toSessionCard(now);
		return !looksSame(before.card, now.card);
	}

	/**
	 * Cards left in this sitting, including the current one. `learning` cards
	 * come back within minutes, and `early` ones need not come up today.
	 */
	counts(): { due: number; new: number; learning: number; early: number } {
		const { steps, reviews, fresh, soon } = this.outlook.groups;
		const { overLimit, notDue } = this.extra();
		const early = this.early ? overLimit.length + notDue.length : 0;
		return { due: steps.length + reviews.length, new: fresh.length, learning: soon.length, early };
	}

	/**
	 * Cards of this session that do not come up by themselves: those over
	 * today's limits, not due yet, or paused. When it is about all cards, only
	 * the first kind counts, since there are always cards of the other two.
	 */
	rest(): { overLimit: number; notDue: number; paused: number } {
		const { overLimit, notDue } = this.extra();
		return { overLimit: overLimit.length, notDue: notDue.length, paused: this.isAboutEverything() ? 0 : this.outlook.paused };
	}

	/** When the next card in its learning steps is due, if any is waiting. */
	nextDueAt(): number | null {
		return this.outlook.groups.notDue.find(({ schedule }) => schedule.phase !== 'review')?.schedule.dueAt ?? null;
	}

	private isAboutEverything(): boolean {
		return this.scope.deck === null && this.scope.filter === 'all';
	}

	/** The cards that `continueEarly` goes on with. Each comes up once a session, or once a day if it goes on for days. */
	private extra(): { overLimit: Candidate[]; notDue: Candidate[] } {
		const { overLimit, notDue } = this.outlook.groups;
		const today = localDay(this.clock());
		const isLeft = ({ schedule: { lastReviewAt: t } }: Candidate) => t === null || t < this.startedAt || localDay(t) < today;
		return { overLimit: overLimit.filter(isLeft), notDue: this.isAboutEverything() ? [] : notDue.filter(isLeft) };
	}

	/** The cards left in this sitting, in the order to show them. */
	private queue(): Candidate[] {
		const { steps, reviews, fresh, soon } = this.outlook.groups;
		const { overLimit, notDue } = this.extra();
		const early = this.early ? [...overLimit, ...notDue] : [];
		return keepSidesApart([...steps, ...reviews, ...fresh, ...early, ...soon], this.lastBlockId);
	}

	/** Keeps other actions out while something is being saved. */
	private async save<T>(task: () => Promise<T>): Promise<T> {
		this.saving = true;
		try {
			return await task();
		} finally {
			this.saving = false;
		}
	}

	/** Looks again at what is left. Returns the card with this key if it still comes up. */
	private lookFor(cardKey: string | undefined): Candidate | undefined {
		this.outlook = this.look(cardKey);
		return this.queue().find(({ key }) => key === cardKey);
	}

	private advance(): void {
		this.outlook = this.look();
		const [next] = this.queue();
		this.current = next ? toSessionCard(next) : null;
		if (!next) this.early = false;
		this.revealed = false;
		this.shownAt = this.clock();
	}

	private look(onScreen?: string): Outlook {
		return new Snapshot(this.index, this.scheduler, this.settings().decks, this.clock()).look(this.scope, onScreen);
	}
}

function toSessionCard({ key, card, schedule }: Candidate): SessionCard {
	return { key, side: parseSideKey(key).side, card, phase: schedule.phase };
}

/** Whether the review pane would show both cards the same way. */
function looksSame(a: IndexedCard, b: IndexedCard): boolean {
	const deckNames = (card: IndexedCard) => card.decks.map(({ name }) => name).join('\n');
	const fields = ['front', 'back', 'path', 'format', 'temporary'] as const;
	return fields.every((field) => a[field] === b[field]) && deckNames(a) === deckNames(b);
}
