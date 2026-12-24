import { SpacedRecallSettings } from '../settings';
import { ReviewRating } from '../storage/events';
import { CardHistory, ReviewEntry } from '../storage/replay';
import { ReviewStore } from '../storage/reviewStore';
import { CardSchedule, CardScheduler, createCardScheduler, fuzzSeed, GradeOutcome, SchedulerConfig } from './cardScheduler';
import { DAY_MS, localDay } from './days';
import { pickDay } from './fuzz';
import { gradingOptions } from './grading';
import { DEFAULT_WEIGHTS } from './weights';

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
	/** Cards that no deck lets through at the moment. */
	paused: number;
	suspended: number;
}

/** What the scheduler needs to know about the cards in the vault. Logs can also hold cards since deleted. */
export interface VaultCards {
	/** Key of every card side. */
	keys(): Iterable<string>;
	/** True while the card's decks are off or leave it out. */
	isPaused(key: string): boolean;
	/** The card's target retention. */
	retention(key: string): number;
}

/** A configuration for every target retention in use. The general one is first. */
function configsFrom(settings: SpacedRecallSettings): SchedulerConfig[] {
	const { fuzzDueDates: fuzz, desiredRetention: general, decks } = settings;
	const weights = settings.weights.length > 0 ? settings.weights : DEFAULT_WEIGHTS;
	const own = Object.values(decks).flatMap((deck) => deck.desiredRetention ?? []);
	return [...new Set([general, ...own])].map((desiredRetention) => ({ weights, desiredRetention, fuzz }));
}

/**
 * Schedules every card in the vault from the review logs, and records new
 * reviews. Schedules are worked out when first asked for and remembered until
 * the card's history or the settings change.
 */
export class ReviewScheduler {
	/** One for each target retention. */
	private engines = new Map<number, CardScheduler>();
	private configKey = '';
	private memo = new Map<string, { version: string; schedule: CardSchedule }>();
	private busy: Promise<unknown> = Promise.resolve();

	constructor(
		private readonly store: ReviewStore,
		private readonly settings: () => SpacedRecallSettings,
		private readonly cards: VaultCards,
		private readonly clock: () => number = () => Date.now(),
	) {}

	/** Applies the current settings. Call it once before use and after settings change. */
	async configure(): Promise<void> {
		const configs = configsFrom(this.settings());
		const key = JSON.stringify(configs);
		if (key === this.configKey) return;
		const engines = await Promise.all(configs.map(async (config) => [config.desiredRetention, await createCardScheduler(config)] as const));
		// Settings changed again while this was loading: the later call applies them.
		if (key !== JSON.stringify(configsFrom(this.settings()))) return;
		this.engines = new Map(engines);
		this.configKey = key;
		this.memo.clear();
	}

	/** Forgets worked-out schedules, for when log files were edited by hand. */
	invalidate(): void {
		this.memo.clear();
	}

	/** What the logs say about a card, if it has any history. */
	history(key: string): CardHistory | undefined {
		return this.store.get(key);
	}

	/** Where a card stands. A card with no history is new. */
	get(key: string): CardSchedule {
		const reviews = this.store.get(key)?.reviews ?? [];
		const version = `${this.cards.retention(key)}:${versionOf(reviews)}`;
		const known = this.memo.get(key);
		if (known?.version === version) return known.schedule;
		const schedule = this.engineFor(key).replay(key, reviews);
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

	/** Records a review and returns the ID of its log entry, which `undo` takes. */
	grade(key: string, rating: ReviewRating, durationMs?: number): Promise<string> {
		return this.inTurn(async () => {
			const t = this.reviewTime(key);
			const due = this.choices(key, t).find((c) => c.rating === rating)?.dueAt;
			return (await this.store.record({ type: 'review', card: key, rating, durationMs, due }, t)).id;
		});
	}

	/** Takes back a review that was given on this device. */
	undo(key: string, id: string): Promise<void> {
		return this.inTurn(async () => {
			await this.store.record({ type: 'undo', card: key, undoes: id });
		});
	}

	/** Takes a card out of all reviews, or brings it back. It keeps its history. */
	setSuspended(key: string, suspended: boolean): Promise<void> {
		return this.inTurn(async () => {
			await this.store.record({ type: suspended ? 'suspend' : 'unsuspend', card: key }, this.reviewTime(key));
		});
	}

	/** How many cards are due on each local day, by `localDay` number, leaving out `except`. */
	dueCounts(except?: string): Map<number, number> {
		const counts = new Map<number, number>();
		for (const key of this.cards.keys()) {
			if (key === except || this.store.get(key)?.suspended || this.cards.isPaused(key)) continue;
			const { dueAt } = this.get(key);
			if (dueAt === null) continue;
			const day = localDay(dueAt);
			counts.set(day, (counts.get(day) ?? 0) + 1);
		}
		return counts;
	}

	summary(): ScheduleSummary {
		const now = this.clock();
		const summary: ScheduleSummary = { new: 0, due: 0, later: 0, paused: 0, suspended: 0 };
		for (const key of this.cards.keys()) {
			const schedule = this.get(key);
			if (this.store.get(key)?.suspended) summary.suspended++;
			else if (this.cards.isPaused(key)) summary.paused++;
			else if (schedule.dueAt === null) summary.new++;
			else if (isDue(schedule, now)) summary.due++;
			else summary.later++;
		}
		return summary;
	}

	/** Runs one task after the other, as a grade depends on the ones before it. */
	private inTurn<T>(task: () => Promise<T>): Promise<T> {
		const run = this.busy.then(task);
		this.busy = run.catch(() => undefined);
		return run;
	}

	/** The engine for a card's target retention. Until `configure` has added a new one, the general one stands in. */
	private engineFor(key: string): CardScheduler {
		const [general] = this.engines.values();
		const engine = this.engines.get(this.cards.retention(key)) ?? general;
		if (!engine) throw new Error('Spaced Recall: the scheduler was used before configure()');
		return engine;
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
		const outcomes = this.engineFor(key).outcomes(reviews, t);
		const balance = this.settings().balanceLoad && outcomes.some((o) => o.window);
		const counts = balance ? this.dueCounts(key) : null;
		const load = counts ? (day: number) => counts.get(localDay(t + day * DAY_MS)) ?? 0 : undefined;
		const seed = fuzzSeed(key, reviews.length + 1);
		const dueAt = (o: GradeOutcome) => (o.window ? t + pickDay(o.window, seed, load) * DAY_MS : o.dueAt);
		return outcomes.map((o) => ({ rating: o.rating, dueAt: dueAt(o), intervalDays: (dueAt(o) - t) / DAY_MS }));
	}
}

/** Changes whenever a card's reviews do, also if one is taken back and another comes in at the same time. */
function versionOf(reviews: ReviewEntry[]): string {
	return `${reviews.length}:${reviews.reduce((sum, { t, rating }) => sum + t * rating, 0)}`;
}

/** Learning steps are timed to the minute. Longer intervals are due from the start of their day. */
export function isDue(schedule: CardSchedule, now: number): boolean {
	if (schedule.dueAt === null) return false;
	return schedule.phase === 'review' ? localDay(schedule.dueAt) <= localDay(now) : schedule.dueAt <= now;
}
