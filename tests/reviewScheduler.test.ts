import { FSRS6_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-6';
import { FSRS7_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-7';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SpacedRecallSettings } from '../src/settings';
import { localDay } from '../src/scheduling/days';
import { ReviewScheduler } from '../src/scheduling/reviewScheduler';
import type { ReviewRating } from '../src/storage/events';
import { ReviewStore } from '../src/storage/reviewStore';
import { MemoryAdapter } from './mocks/memoryAdapter';

const DAY = 86_400_000;
const T0 = new Date(2026, 0, 5, 9).getTime();

async function setup(opts: { settings?: Partial<SpacedRecallSettings>; keys?: string[]; adapter?: MemoryAdapter; device?: string } = {}) {
	const time = { now: T0 };
	const settings: SpacedRecallSettings = { ...DEFAULT_SETTINGS, ...opts.settings };
	const adapter = opts.adapter ?? new MemoryAdapter();
	const store = new ReviewStore(adapter, () => adapter.vaultFiles(), '.plugin', opts.device ?? 'phone', () => time.now);
	await store.load();
	const keys = opts.keys ?? ['abc'];
	/** Keys of the cards that no deck lets through. */
	const paused = new Set<string>();
	/** Target retention of cards whose deck has its own. */
	const retention = new Map<string, number>();
	const cards = {
		keys: () => keys,
		isPaused: (key: string) => paused.has(key),
		retention: (key: string) => retention.get(key) ?? settings.desiredRetention,
	};
	const scheduler = new ReviewScheduler(store, () => settings, cards, () => time.now);
	await scheduler.configure();
	/** Grades a card and returns where that leaves it. */
	const grade = async (key: string, rating: ReviewRating, durationMs?: number) => {
		await scheduler.grade(key, rating, durationMs);
		return scheduler.get(key);
	};
	return { time, settings, store, scheduler, grade, keys, paused, retention };
}

describe('ReviewScheduler.options', () => {
	it('offers four grades, each due later than the one before', async () => {
		const { scheduler } = await setup();
		const options = scheduler.options('abc');
		expect(options.map((o) => o.label)).toEqual(['Again', 'Hard', 'Good', 'Easy']);
		for (let i = 1; i < options.length; i++) expect(options[i]?.dueAt).toBeGreaterThan(options[i - 1]?.dueAt ?? Infinity);
	});

	it('offers Again and Good in two-button mode, with the same dates', async () => {
		const four = (await setup()).scheduler.options('abc');
		const two = (await setup({ settings: { gradingButtons: 2 } })).scheduler.options('abc');
		expect(two).toEqual([four[0], four[2]]);
	});
});

describe('ReviewScheduler.grade', () => {
	it('schedules the card for exactly the date the button showed', async () => {
		const { scheduler, grade, time } = await setup();
		for (let i = 0; i < 4; i++) {
			const shown = scheduler.options('abc')[2]?.dueAt;
			const after = await grade('abc', 3);
			expect(after.dueAt).toBe(shown);
			time.now = after.dueAt ?? 0;
		}
	});

	it('gives another device the same schedule from the synced log', async () => {
		const adapter = new MemoryAdapter();
		const phone = await setup({ adapter, device: 'phone' });
		for (let i = 0; i < 4; i++) phone.time.now = (await phone.grade('abc', 3, 1200)).dueAt ?? 0;
		const laptop = await setup({ adapter, device: 'laptop' });
		expect(laptop.scheduler.get('abc')).toEqual(phone.scheduler.get('abc'));
		expect(laptop.store.get('abc')?.reviews[0]?.durationMs).toBe(1200);
	});

	it('takes both of two quick grades in turn', async () => {
		const { scheduler } = await setup();
		await Promise.all([scheduler.grade('abc', 1), scheduler.grade('abc', 3)]);
		expect(scheduler.get('abc').reps).toBe(2);
	});

	it('still counts as the latest review when another device’s clock runs ahead', async () => {
		const adapter = new MemoryAdapter();
		const ahead = await setup({ adapter, device: 'ahead' });
		ahead.time.now = T0 + 3_600_000;
		await ahead.scheduler.grade('abc', 1);
		const { scheduler, store } = await setup({ adapter, device: 'behind' });
		expect(scheduler.options('abc')).toHaveLength(4);
		await scheduler.grade('abc', 3);
		expect(store.get('abc')?.reviews.map((r) => r.rating)).toEqual([1, 3]);
	});

	it('starts over after a reset', async () => {
		const { scheduler, store } = await setup();
		await scheduler.grade('abc', 3);
		await store.record({ type: 'reset', card: 'abc' });
		expect(scheduler.get('abc').phase).toBe('new');
	});
});

describe('ReviewScheduler.undo', () => {
	it('puts the card back where it was', async () => {
		const { scheduler, grade, time } = await setup();
		const before = await grade('abc', 3);
		time.now = before.dueAt ?? 0;
		const id = await scheduler.grade('abc', 1);
		expect(scheduler.get('abc').lapses).toBe(1);
		await scheduler.undo('abc', id);
		expect(scheduler.get('abc')).toEqual(before);
	});

	it('goes by the new grade, even if it is given at the same moment', async () => {
		const { scheduler, grade } = await setup();
		const id = await scheduler.grade('abc', 1);
		expect(scheduler.get('abc').phase).toBe('learning');
		await scheduler.undo('abc', id);
		expect((await grade('abc', 4)).phase).toBe('review');
	});
});

describe('ReviewScheduler.setSuspended', () => {
	it('takes a card out and brings it back with its history', async () => {
		const { scheduler, grade } = await setup();
		const before = await grade('abc', 3);
		await scheduler.setSuspended('abc', true);
		expect(scheduler.summary()).toMatchObject({ later: 0, suspended: 1 });
		await scheduler.setSuspended('abc', false);
		expect(scheduler.summary()).toMatchObject({ later: 1, suspended: 0 });
		expect(scheduler.get('abc')).toEqual(before);
	});

	it('wins over what another device did, even if that one’s clock runs ahead', async () => {
		const adapter = new MemoryAdapter();
		const laptop = await setup({ adapter, device: 'laptop' });
		laptop.time.now = T0 + DAY;
		await laptop.scheduler.setSuspended('abc', true);
		const phone = await setup({ adapter, device: 'phone' });
		await phone.scheduler.setSuspended('abc', false);
		expect(phone.scheduler.history('abc')?.suspended).toBe(false);
	});
});

describe('load balancing', () => {
	/** Gives each card the same history, then returns how many are due on each day. */
	async function spread(balance: boolean): Promise<number[]> {
		const keys = Array.from({ length: 60 }, (_, i) => `card${i}`);
		const { scheduler, time } = await setup({ keys, settings: { balanceLoad: balance } });
		const perDay = new Map<number, number>();
		for (const t of [T0, T0 + 5 * DAY, T0 + 30 * DAY]) {
			time.now = t;
			for (const key of keys) await scheduler.grade(key, 3);
		}
		for (const key of keys) {
			const day = localDay(scheduler.get(key).dueAt ?? 0);
			perDay.set(day, (perDay.get(day) ?? 0) + 1);
		}
		return [...perDay.values()];
	}

	it('evens out the number of cards due each day', async () => {
		const balanced = await spread(true);
		expect(Math.max(...balanced) - Math.min(...balanced)).toBeLessThanOrEqual(1);
		expect(Math.max(...(await spread(false)))).toBeGreaterThan(Math.max(...balanced));
	});

	it('ignores cards that are suspended, paused or no longer in the vault', async () => {
		const { scheduler, store, keys, paused, time } = await setup({ keys: ['a', 'gone', 'suspended', 'paused'] });
		for (const key of keys) await scheduler.grade(key, 3);
		time.now = scheduler.get('a').dueAt ?? 0;
		await store.record({ type: 'suspend', card: 'suspended' });
		paused.add('paused');
		keys.splice(1, 1);
		expect([...scheduler.dueCounts().values()]).toEqual([1]);
	});
});

describe('ReviewScheduler settings', () => {
	it('goes by the FSRS-7 defaults unless there are own weights', async () => {
		const intervals = async (weights: number[]) => {
			const { scheduler } = await setup({ settings: { weights, fuzzDueDates: false } });
			return scheduler.options('abc').map((o) => o.intervalDays);
		};
		expect(await intervals([])).toEqual(await intervals([...FSRS7_DEFAULT_WEIGHTS]));
		expect(await intervals([])).not.toEqual(await intervals([...FSRS6_DEFAULT_WEIGHTS]));
	});

	it('reschedules from the logs when the settings change', async () => {
		const { scheduler, grade, settings, time } = await setup({ settings: { fuzzDueDates: false } });
		time.now = (await grade('abc', 3)).dueAt ?? 0;
		const before = (await grade('abc', 3)).intervalDays;
		settings.desiredRetention = 0.97;
		await scheduler.configure();
		expect(scheduler.get('abc').intervalDays).toBeLessThan(before);
	});
});

describe('ReviewScheduler retention', () => {
	const settings = { fuzzDueDates: false, decks: { dbms: { desiredRetention: 0.8 } } };

	it('schedules each card for the target retention of its own deck', async () => {
		const { scheduler, grade, retention, time } = await setup({ settings });
		retention.set('dbms', 0.8);
		time.now = Math.max((await grade('abc', 3)).dueAt ?? 0, (await grade('dbms', 3)).dueAt ?? 0);
		expect(scheduler.options('dbms')[2]?.dueAt).toBeGreaterThan(scheduler.options('abc')[2]?.dueAt ?? Infinity);
		await scheduler.grade('abc', 3);
		await scheduler.grade('dbms', 3);
		expect(scheduler.get('dbms').intervalDays).toBeGreaterThan(scheduler.get('abc').intervalDays);
	});

	it('moves the due date at once when a card changes decks', async () => {
		const { scheduler, grade, retention, time } = await setup({ settings });
		time.now = (await grade('abc', 3)).dueAt ?? 0;
		const before = (await grade('abc', 3)).intervalDays;
		retention.set('abc', 0.8);
		expect(scheduler.get('abc').intervalDays).toBeGreaterThan(before);
	});

	it('goes on with the general one until changed deck settings are applied', async () => {
		const { scheduler, grade, retention, settings: current } = await setup({ settings: { fuzzDueDates: false } });
		const general = await grade('abc', 4);
		current.decks = { dbms: { desiredRetention: 0.8 } };
		retention.set('abc', 0.8);
		expect(scheduler.get('abc')).toEqual(general);
		await scheduler.configure();
		expect(scheduler.get('abc').intervalDays).toBeGreaterThan(general.intervalDays);
	});
});

describe('ReviewScheduler.summary', () => {
	it('counts new, due, later, paused and suspended cards', async () => {
		const { scheduler, store, paused, time } = await setup({ keys: ['new', 'due', 'later', 'paused', 'suspended', 'both'] });
		await scheduler.grade('due', 3);
		await scheduler.grade('suspended', 3);
		for (const card of ['suspended', 'both']) await store.record({ type: 'suspend', card });
		for (const card of ['paused', 'both']) paused.add(card);
		// Due at some time later today still counts as due today.
		time.now = new Date(scheduler.get('due').dueAt ?? 0).setHours(0, 0, 0, 0);
		await scheduler.grade('later', 3);
		expect(scheduler.summary()).toEqual({ new: 1, due: 1, later: 1, paused: 1, suspended: 2 });
	});

	it('does not call a learning card due before its step is over', async () => {
		const { scheduler, time } = await setup();
		await scheduler.grade('abc', 1);
		expect(scheduler.summary()).toMatchObject({ due: 0, later: 1 });
		time.now = scheduler.get('abc').dueAt ?? 0;
		expect(scheduler.summary()).toMatchObject({ due: 1, later: 0 });
	});
});
