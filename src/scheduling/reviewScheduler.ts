import { SpacedRecallSettings } from '../settings';
import { ReviewRating } from '../storage/events';
import { CardHistory, ReviewEntry } from '../storage/replay';
import { ReviewStore } from '../storage/reviewStore';
import { CardSchedule, CardScheduler, createCardScheduler, fuzzSeed, GradeOutcome, SchedulerConfig } from './cardScheduler';
import { DAY_MS, localDay } from './days';
import { pickDay } from './fuzz';
import { gradingOptions } from './grading';

/** One button in the review pane, and what pressing it does. */
export interface GradeChoice {
	rating: ReviewRating;
	label: string;
	dueAt: number;
	intervalDays: number;
}

export interface ScheduleSummary {
	new: number;
	/** Due now, or for cards past the learning steps, at any time today. */
	due: number;
	later: number;
	suspended: number;
}

function configFrom(settings: SpacedRecallSettings): SchedulerConfig {
	return { weights: settings.weights, desiredRetention: settings.desiredRetention, fuzz: settings.fuzzDueDates };
}

/**
 * Schedules every card in the vault from the review logs, and records new
 * reviews. Schedules are worked out when first asked for and remembered until
 * the card's history or the settings change.
 */
export class ReviewScheduler {
	private engine: CardScheduler | null = null;
	private configKey = '';
	private memo = new Map<string, { version: string; schedule: CardSchedule }>();
	private grading: Promise<unknown> = Promise.resolve();

	/** `cardKeys` lists the card sides now in the vault. Logs can also hold cards since deleted. */
	constructor(
		private readonly store: ReviewStore,
		private readonly settings: () => SpacedRecallSettings,
		private readonly cardKeys: () => Iterable<string>,
		private readonly clock: () => number = () => Date.now(),
	) {}

	/** Applies the current settings. Call it once before use and after settings change. */
	async configure(): Promise<void> {
		const config = configFrom(this.settings());
		const key = JSON.stringify(config);
		if (key === this.configKey) return;
		const engine = await createCardScheduler(config);
		// Settings changed again while this was loading: the later call applies them.
		if (key !== JSON.stringify(configFrom(this.settings()))) return;
		this.engine = engine;
		this.configKey = key;
		this.memo.clear();
	}

	/** Forgets worked-out schedules, for when log files were edited by hand. */
	invalidate(): void {
		this.memo.clear();
	}

	/** Where a card stands. A card with no history is new. */
	get(key: string): CardSchedule {
		const history = this.store.get(key);
		const reviews = history?.reviews ?? [];
		const version = versionOf(history);
		const known = this.memo.get(key);
		if (known?.version === version) return known.schedule;
		const schedule = this.ready().replay(key, reviews);
		this.memo.set(key, { version, schedule });
		return schedule;
	}

	/** The grades to offer for a card, with the date each one leads to. */
	options(key: string): GradeChoice[] {
		const choices = this.choices(key, this.reviewTime(key));
		return gradingOptions(this.settings().gradingButtons).flatMap(({ rating, label }) => {
			const choice = choices.find((c) => c.rating === rating);
			return choice ? [{ ...choice, label }] : [];
		});
	}

	/** Records a review and returns the card's new schedule. Quick repeated calls run one at a time. */
	grade(key: string, rating: ReviewRating, durationMs?: number): Promise<CardSchedule> {
		const run = this.grading.then(async () => {
			const t = this.reviewTime(key);
			const due = this.choices(key, t).find((c) => c.rating === rating)?.dueAt;
			await this.store.record({ type: 'review', card: key, rating, durationMs, due }, t);
			return this.get(key);
		});
		this.grading = run.catch(() => undefined);
		return run;
	}

	/** How many cards are due on each local day, by `localDay` number, leaving out `except`. */
	dueCounts(except?: string): Map<number, number> {
		const counts = new Map<number, number>();
		for (const key of this.cardKeys()) {
			if (key === except || this.store.get(key)?.suspended) continue;
			const { dueAt } = this.get(key);
			if (dueAt === null) continue;
			const day = localDay(dueAt);
			counts.set(day, (counts.get(day) ?? 0) + 1);
		}
		return counts;
	}

	/** Every card side that can be reviewed, now or later, with its schedule. Suspended cards are left out. */
	candidates(): { key: string; schedule: CardSchedule }[] {
		const found: { key: string; schedule: CardSchedule }[] = [];
		for (const key of this.cardKeys()) {
			if (!this.store.get(key)?.suspended) found.push({ key, schedule: this.get(key) });
		}
		return found;
	}

	summary(): ScheduleSummary {
		const now = this.clock();
		const summary: ScheduleSummary = { new: 0, due: 0, later: 0, suspended: 0 };
		for (const key of this.cardKeys()) {
			const schedule = this.get(key);
			if (this.store.get(key)?.suspended) summary.suspended++;
			else if (schedule.dueAt === null) summary.new++;
			else if (isDue(schedule, now)) summary.due++;
			else summary.later++;
		}
		return summary;
	}

	private ready(): CardScheduler {
		if (!this.engine) throw new Error('Spaced Recall: the scheduler was used before configure()');
		return this.engine;
	}

	/**
	 * Now, or just after the card's newest event if another device's clock ran
	 * ahead. Otherwise that older review would count as the latest one.
	 */
	private reviewTime(key: string): number {
		const last = this.store.get(key)?.lastEventAt;
		return last === undefined ? this.clock() : Math.max(this.clock(), last + 1);
	}

	private choices(key: string, t: number): Omit<GradeChoice, 'label'>[] {
		const reviews: ReviewEntry[] = this.store.get(key)?.reviews ?? [];
		const outcomes = this.ready().outcomes(reviews, t);
		const balance = this.settings().balanceLoad && outcomes.some((o) => o.window);
		const counts = balance ? this.dueCounts(key) : null;
		const load = counts ? (day: number) => counts.get(localDay(t + day * DAY_MS)) ?? 0 : undefined;
		const seed = fuzzSeed(key, reviews.length + 1);
		const dueAt = (o: GradeOutcome) => (o.window ? t + pickDay(o.window, seed, load) * DAY_MS : o.dueAt);
		return outcomes.map((o) => ({ rating: o.rating, dueAt: dueAt(o), intervalDays: (dueAt(o) - t) / DAY_MS }));
	}
}

/** Changes whenever a card's reviews do. Logs only grow, so length, last review and reset are enough. */
function versionOf(history: CardHistory | undefined): string {
	if (!history) return '';
	return `${history.resetAt ?? ''}:${history.reviews.length}:${history.reviews[history.reviews.length - 1]?.t ?? ''}`;
}

/** Learning steps are timed to the minute. Longer intervals are due from the start of their day. */
export function isDue(schedule: CardSchedule, now: number): boolean {
	if (schedule.dueAt === null) return false;
	return schedule.phase === 'review' ? localDay(schedule.dueAt) <= localDay(now) : schedule.dueAt <= now;
}
