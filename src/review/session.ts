import { parseSideKey } from '../cards/blockIds';
import type { CardIndex } from '../cards/cardIndex';
import type { CardSide, IndexedCard } from '../cards/types';
import { DailyLimits, usedToday } from '../decks/dailyLimits';
import { openDecks } from '../decks/deckRules';
import type { CardPhase } from '../scheduling/cardScheduler';
import { localDay } from '../scheduling/days';
import type { GradeChoice, ReviewScheduler } from '../scheduling/reviewScheduler';
import type { SpacedRecallSettings } from '../settings';
import type { ReviewRating } from '../storage/events';
import { Candidate, groupQueue, keepSidesApart, QueueGroups } from './queue';
import { EVERYTHING, passesFilter, ReviewScope } from './scope';

/** Longer than this, the user was probably away, so it would spoil the statistics. */
const MAX_ANSWER_MS = 60_000;

/** The card side being asked. */
export interface SessionCard {
	key: string;
	side: CardSide;
	card: IndexedCard;
	phase: CardPhase;
}

/** The cards a session is about, as they stand now. */
interface Outlook {
	groups: QueueGroups;
	/** How many more there are that no deck lets through. */
	paused: number;
}

/**
 * One sitting of reviews. It holds no queue: the next card is chosen from the
 * schedule each time, so edits, new cards, changed decks and reviews synced
 * from other devices count at once.
 */
export class ReviewSession {
	current: SessionCard | null = null;
	revealed = false;
	/** Grades given since the session started. */
	reviewed = 0;
	scope: ReviewScope = EVERYTHING;
	/** True while going on with cards that need not come up today. */
	private early = false;
	private startedAt = 0;
	private shownAt = 0;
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

	/** Starts a session about `scope` and moves to its first card, or to none when nothing is left for now. */
	start(scope: ReviewScope = EVERYTHING): void {
		this.scope = scope;
		this.startedAt = this.clock();
		this.reviewed = 0;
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
		const { current } = this;
		if (!current || !this.revealed || this.saving) return false;
		this.saving = true;
		try {
			await this.scheduler.grade(current.key, rating, Math.min(this.clock() - this.shownAt, MAX_ANSWER_MS));
		} finally {
			this.saving = false;
		}
		this.reviewed++;
		this.lastBlockId = current.card.blockId;
		this.advance();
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
		this.outlook = this.look(before?.key);
		const now = this.queue().find(({ key }) => key === before?.key);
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

	private advance(): void {
		this.outlook = this.look();
		const [next] = this.queue();
		this.current = next ? toSessionCard(next) : null;
		if (!next) this.early = false;
		this.revealed = false;
		this.shownAt = this.clock();
	}

	/**
	 * Goes through the vault for the cards in the scope. The one on screen goes
	 * first, so that a card added before it cannot take its place in the limits.
	 */
	private look(onScreen?: string): Outlook {
		const now = this.clock();
		const { decks } = this.settings();
		const { deck, filter } = this.scope;
		const limits = new DailyLimits(decks);
		const candidates: Candidate[] = [];
		let paused = 0;
		for (const { key, card } of this.index.sides()) {
			const history = this.scheduler.history(key);
			const reviews = history?.reviews ?? [];
			const used = usedToday(reviews, now);
			if (used) limits.spend(used, card.decks);

			const inScope = deck === null ? card.decks : card.decks.filter(({ keys }) => keys.includes(deck));
			if (inScope.length === 0 || history?.suspended || !passesFilter(filter, card, reviews, now)) continue;
			const through = openDecks({ decks: inScope, temporary: card.temporary }, decks);
			if (through.length === 0) {
				paused++;
				continue;
			}
			const candidate = { key, card, through, schedule: this.scheduler.get(key) };
			if (key === onScreen) candidates.unshift(candidate);
			else candidates.push(candidate);
		}
		return { groups: groupQueue(candidates, decks, limits, now), paused };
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
