import { parseSideKey } from '../cards/blockIds';
import type { CardIndex } from '../cards/cardIndex';
import type { CardSide, IndexedCard } from '../cards/types';
import type { CardPhase } from '../scheduling/cardScheduler';
import type { GradeChoice, ReviewScheduler } from '../scheduling/reviewScheduler';
import type { ReviewRating } from '../storage/events';
import { groupQueue, orderQueue } from './queue';

/** Longer than this, the user was probably away, so it would spoil the statistics. */
const MAX_ANSWER_MS = 60_000;

/** The card side being asked. */
export interface SessionCard {
	key: string;
	side: CardSide;
	card: IndexedCard;
	phase: CardPhase;
}

/**
 * One sitting of reviews. It holds no queue: the next card is chosen from the
 * schedule each time, so edits, new cards and reviews synced from other
 * devices count at once.
 */
export class ReviewSession {
	current: SessionCard | null = null;
	revealed = false;
	/** Grades given in this session. */
	reviewed = 0;
	private shownAt = 0;
	private lastBlockId: string | null = null;
	private saving = false;

	constructor(
		private readonly index: CardIndex,
		private readonly scheduler: ReviewScheduler,
		private readonly clock: () => number = () => Date.now(),
	) {}

	/** Moves to the next card, or to none when nothing is left for now. */
	advance(): void {
		this.current = null;
		this.revealed = false;
		this.shownAt = this.clock();
		for (const { key } of orderQueue(this.scheduler.candidates(), this.clock(), this.lastBlockId)) {
			this.current = this.lookUp(key);
			if (this.current) return;
		}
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

	/** Catches up with changed notes. Returns whether there is something different to show. */
	refresh(): boolean {
		if (this.saving) return false;
		const before = this.current;
		if (!before) {
			this.advance();
			return this.current !== null;
		}
		const now = this.lookUp(before.key);
		if (!now) {
			this.advance();
			return true;
		}
		this.current = now;
		const same = (['front', 'back', 'path', 'format'] as const).every((field) => now.card[field] === before.card[field]);
		return !same;
	}

	/** Cards left in this sitting, including the current one. `learning` cards come back within minutes. */
	counts(): { due: number; new: number; learning: number } {
		const { steps, reviews, fresh, soon } = groupQueue(this.scheduler.candidates(), this.clock());
		return { due: steps.length + reviews.length, new: fresh.length, learning: soon.length };
	}

	/** When the next card in its learning steps is due, if any is waiting. */
	nextDueAt(): number | null {
		const times = this.scheduler
			.candidates()
			.filter(({ schedule }) => schedule.phase === 'learning' || schedule.phase === 'relearning')
			.map(({ schedule }) => schedule.dueAt ?? Infinity);
		return times.length > 0 ? Math.min(...times) : null;
	}

	private lookUp(key: string): SessionCard | null {
		const { blockId, side } = parseSideKey(key);
		const card = this.index.get(blockId);
		if (!card || (side === 'reverse' && (card.format !== 'reversed' || card.emptyAnswer))) return null;
		return { key, side, card, phase: this.scheduler.get(key).phase };
	}
}
