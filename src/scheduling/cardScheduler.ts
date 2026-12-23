import { DEFAULT_MAXIMUM_INTERVAL, DefaultScheduler, State } from 'ts-fsrs';
import { ReviewRating } from '../storage/events';
import { ReviewEntry } from '../storage/replay';
import { DAY_MS } from './days';
import { DayWindow, fuzzWindows, pickDay } from './fuzz';
import { modelForWeights } from './weights';

export interface SchedulerConfig {
	weights: number[];
	/** The chance of recall at which a card comes due, between 0 and 1. */
	desiredRetention: number;
	/** Spread due dates over a few days around the exact interval. */
	fuzz: boolean;
}

export type CardPhase = 'new' | 'learning' | 'review' | 'relearning';

/** Where a card stands after its reviews. Always derived from the logs, never saved. */
export interface CardSchedule {
	phase: CardPhase;
	/** When the card is due, or null for a new card. */
	dueAt: number | null;
	lastReviewAt: number | null;
	/** Days from the last review to the due date. */
	intervalDays: number;
	/** FSRS memory state. Both are 0 for a new card. */
	stability: number;
	difficulty: number;
	reps: number;
	lapses: number;
}

/** What one grade would do to a card, before a day is picked inside the window. */
export interface GradeOutcome {
	rating: ReviewRating;
	/** The exact FSRS due date. */
	dueAt: number;
	/** The days the due date may move to, or null if it must stay exact. */
	window: DayWindow | null;
}

/** The part of a ts-fsrs card used here. It is the same for every model version. */
interface EngineCard {
	state: State;
	dueAt: Date;
	lastReviewAt: Date | null;
	stability: number;
	difficulty: number;
	reps: number;
	lapses: number;
}

/** The part of a ts-fsrs scheduler used here. */
interface Engine {
	newCard(options: { now: Date }): EngineCard;
	review(input: { card: EngineCard; now: Date; grade: ReviewRating }): { card: EngineCard };
	preview(input: { card: EngineCard; now: Date }): Iterable<{ grade: ReviewRating; card: EngineCard }>;
}

const NEW_CARD: CardSchedule = {
	phase: 'new',
	dueAt: null,
	lastReviewAt: null,
	intervalDays: 0,
	stability: 0,
	difficulty: 0,
	reps: 0,
	lapses: 0,
};

/** Allows for rounding when checking that a logged due date is inside a window. */
const DUE_TOLERANCE_DAYS = 0.001;

const PHASES: Record<State, CardPhase> = {
	[State.New]: 'new',
	[State.Learning]: 'learning',
	[State.Review]: 'review',
	[State.Relearning]: 'relearning',
};

/** Picks between equally good days. The same card and review give the same seed everywhere. */
export function fuzzSeed(key: string, reps: number): string {
	return `${key}/${reps}`;
}

/**
 * Turns one card's review history into its schedule. It keeps no state, so
 * the same logs and settings give the same schedule on every device.
 *
 * Fuzz is applied here rather than by ts-fsrs, because load balancing needs
 * to choose the day itself.
 */
export class CardScheduler {
	constructor(
		private readonly engine: Engine,
		private readonly fuzz: boolean,
	) {}

	/** Replays `reviews`, oldest first. */
	replay(key: string, reviews: readonly ReviewEntry[]): CardSchedule {
		const last = reviews[reviews.length - 1];
		if (!last) return { ...NEW_CARD };
		const graded = this.gradeAll(this.step(reviews.slice(0, -1), last.t), last.t);
		const result = graded.find((g) => g.outcome.rating === last.rating);
		if (!result) throw new Error(`Spaced Recall: no outcome for rating ${last.rating}`);

		const { card, outcome } = result;
		const dueAt = this.settleDue(outcome, last, fuzzSeed(key, card.reps));
		return {
			phase: PHASES[card.state],
			dueAt,
			lastReviewAt: last.t,
			intervalDays: (dueAt - last.t) / DAY_MS,
			stability: card.stability,
			difficulty: card.difficulty,
			reps: card.reps,
			lapses: card.lapses,
		};
	}

	/** What each grade, from Again to Easy, would do at `now`. */
	outcomes(reviews: readonly ReviewEntry[], now: number): GradeOutcome[] {
		return this.gradeAll(this.step(reviews, now), now).map((g) => g.outcome);
	}

	private step(reviews: readonly ReviewEntry[], now: number): EngineCard {
		let card = this.engine.newCard({ now: new Date(reviews[0]?.t ?? now) });
		for (const { t, rating } of reviews) card = this.engine.review({ card, now: new Date(t), grade: rating }).card;
		return card;
	}

	private gradeAll(card: EngineCard, now: number): { card: EngineCard; outcome: GradeOutcome }[] {
		const results = [...this.engine.preview({ card, now: new Date(now) })];
		const intervals = results.map((r) => (r.card.dueAt.getTime() - now) / DAY_MS);
		const elapsed = card.lastReviewAt ? (now - card.lastReviewAt.getTime()) / DAY_MS : 0;
		const windows = this.fuzz ? fuzzWindows(intervals, elapsed, DEFAULT_MAXIMUM_INTERVAL) : [];
		return results.map((r, i) => ({
			card: r.card,
			outcome: { rating: r.grade, dueAt: r.card.dueAt.getTime(), window: windows[i] ?? null },
		}));
	}

	/**
	 * The due date chosen at review time is in the log, and is kept while it
	 * fits. It stops fitting when a review from another device is merged in
	 * before it or the weights change, and then the seed picks a new day.
	 */
	private settleDue(outcome: GradeOutcome, review: ReviewEntry, seed: string): number {
		const { window } = outcome;
		if (!window) return outcome.dueAt;
		if (review.due !== undefined) {
			const days = (review.due - review.t) / DAY_MS;
			if (days >= window.min - DUE_TOLERANCE_DAYS && days <= window.max + DUE_TOLERANCE_DAYS) return review.due;
		}
		return review.t + pickDay(window, seed) * DAY_MS;
	}
}

export async function createCardScheduler(config: SchedulerConfig): Promise<CardScheduler> {
	const engine = await DefaultScheduler({
		version: modelForWeights(config.weights),
		weights: config.weights,
		desiredRetention: config.desiredRetention,
		enableFuzz: false,
	});
	// The return type differs by model version; Engine is what they share.
	return new CardScheduler(engine as unknown as Engine, config.fuzz);
}
