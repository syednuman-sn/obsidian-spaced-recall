import { describe, expect, it } from 'vitest';
import { CardIndex } from '../src/cards/cardIndex';
import { indexNote } from '../src/cards/noteCards';
import { overview } from '../src/dashboard/overview';
import { cardsInDecks } from '../src/decks/deckCards';
import { ReviewSession } from '../src/review/session';
import { ReviewScheduler } from '../src/scheduling/reviewScheduler';
import { DEFAULT_SETTINGS, SpacedRecallSettings } from '../src/settings';
import type { ReviewRating } from '../src/storage/events';
import { ReviewStore } from '../src/storage/reviewStore';
import { MemoryAdapter } from './mocks/memoryAdapter';

const DAY = 86_400_000;
const T0 = new Date(2026, 0, 5, 9).getTime();

async function setup(text: string, changed: Partial<SpacedRecallSettings> = {}) {
	const time = { now: T0 };
	const settings: SpacedRecallSettings = { ...DEFAULT_SETTINGS, fuzzDueDates: false, ...changed };
	const index = new CardIndex();
	index.setNote('a.md', indexNote(text, { path: 'a.md', title: 'a', tags: [], frontmatter: null, editedAt: T0 }, settings));
	const adapter = new MemoryAdapter();
	const store = new ReviewStore(adapter, () => adapter.vaultFiles(), '.plugin', 'phone', () => time.now);
	const scheduler = new ReviewScheduler(store, () => settings, cardsInDecks(index, () => settings), () => time.now);
	await scheduler.configure();
	const grade = async (key: string, ...ratings: ReviewRating[]) => {
		for (const rating of ratings) await scheduler.grade(key, rating);
	};
	/** Forgets a card this many times, so that it is due again tomorrow or so. */
	const forget = async (key: string, times: number) => {
		await scheduler.grade(key, 4);
		for (let i = 0; i < times; i++) {
			time.now = Math.max(time.now, scheduler.get(key).dueAt ?? 0);
			await scheduler.grade(key, 1);
			while (scheduler.get(key).phase !== 'review') await scheduler.grade(key, 3);
		}
	};
	const look = () => overview({ index, scheduler, store, settings }, time.now);
	return { time, settings, index, store, scheduler, grade, forget, look };
}

const DECKS = 'a;;1 #review/dbms ^one\nb;;2 #review/dbms/joins ^two\nc;;3 #review/os ^three\nd;;4 ^four';

describe('overview of what to do', () => {
	it('counts what is due and new, in each deck and overall', async () => {
		const { look, grade, time } = await setup(DECKS);
		await grade('two', 4);
		time.now += 60 * DAY;
		const { due, fresh, decks } = look();
		expect({ due, fresh }).toEqual({ due: 1, fresh: 3 });
		expect(decks.map((deck) => [deck.name, deck.depth, deck.due, deck.fresh])).toEqual([
			['dbms', 0, 1, 1],
			['dbms/joins', 1, 1, 0],
			['os', 0, 0, 1],
			['', 0, 0, 1],
		]);
	});

	it('counts a card in its learning steps as due, as a session would show it', async () => {
		const { look, grade } = await setup(DECKS);
		await grade('three', 1);
		expect(look()).toMatchObject({ due: 1, fresh: 3 });
	});

	it('gives each deck the number of cards that a session about it has', async () => {
		const text = 'a;;1 #review/dbms ^a1\nb;;2 #review/dbms ^a2\nc;;3 #review/dbms/joins ^a3\nd;;4 #review/os #sec ^a4\ne;;5 #review/os ^a5';
		const { look, index, scheduler, settings, time } = await setup(text, { decks: { dbms: { newPerDay: 2 }, os: { includeTemporary: false } } });
		const session = new ReviewSession(index, scheduler, () => settings, () => time.now);
		for (const deck of look().decks) {
			session.start({ deck: deck.key, filter: 'all' });
			expect([deck.key, deck.due, deck.fresh]).toEqual([deck.key, session.counts().due, session.counts().new]);
		}
		expect(look().decks.map((deck) => deck.fresh)).toEqual([2, 1, 1]);
	});

	it('marks the decks that are off, with their sub-decks', async () => {
		const { look } = await setup(DECKS, { decks: { dbms: { active: false } } });
		expect(look().decks.map((deck) => [deck.name, deck.isOn, deck.fresh])).toEqual([
			['dbms', false, 0],
			['dbms/joins', false, 0],
			['os', true, 1],
			['', true, 1],
		]);
	});

	it('counts what comes due tomorrow and in the next 7 days, leaving out today', async () => {
		const { look, store, scheduler, grade } = await setup('a;;1 ^one\nb;;2 ^two\nc;;3 ^three\nd;;4 ^four\ne;;5 ^five');
		await grade('five', 4);
		const { intervalDays } = scheduler.get('five');
		const comesDue = (card: string, days: number) => store.record({ type: 'review', card, rating: 4 }, T0 + (days - intervalDays) * DAY);
		await comesDue('one', 0);
		await comesDue('two', 1);
		await comesDue('three', 7);
		await comesDue('four', 8);
		expect(look()).toMatchObject({ tomorrow: 1, week: 2 });
	});
});

describe('overview of the cards', () => {
	it('counts them by how far they are', async () => {
		const { look, scheduler, grade, time } = await setup('a;;1 ^one\nb;;2 ^two\nc;;3 ^three\nd;;4 ^four\ne;;5 ^five\nf;;6 #review/os ^six', { decks: { os: { active: false } } });
		await grade('two', 1);
		await grade('three', 3, 3);
		await grade('four', 4);
		while (scheduler.get('four').intervalDays < 21) {
			time.now = scheduler.get('four').dueAt ?? 0;
			await grade('four', 4);
		}
		await scheduler.setSuspended('five', true);
		expect(look().stages).toEqual({ new: 1, learning: 1, review: 1, learned: 1, paused: 1, suspended: 1 });
	});

	it('lists the cards that keep being forgotten, worst first', async () => {
		const { look, forget, settings } = await setup('a;;1 #review/os ^one\nb;;;2 ^two\nc;;3 ^three\nd;;4 ^four', { leechThreshold: 2 });
		await forget('one', 2);
		await forget('two:rev', 3);
		await forget('three', 1);
		expect(look().leeches).toEqual([
			{ key: 'two:rev', question: '2', isPlain: false, path: 'a.md', lapses: 3 },
			{ key: 'one', question: 'a', isPlain: false, path: 'a.md', lapses: 2 },
		]);
		settings.leechThreshold = 0;
		expect(look().leeches).toEqual([]);
	});

	it('leaves out of that list what does not come up anyway, and lists what is suspended, newest first', async () => {
		const { look, forget, scheduler, settings, time } = await setup('a;;1 #review/os ^one\nb;;2 ^two\nc;;3 ^three', { leechThreshold: 1 });
		await forget('one', 1);
		await forget('two', 1);
		await scheduler.setSuspended('two', true);
		time.now += DAY;
		await scheduler.setSuspended('three', true);
		settings.decks = { os: { active: false } };
		expect(look().leeches).toEqual([]);
		expect(look().suspended.map(({ key }) => key)).toEqual(['three', 'two']);
	});

	it('has the numbers of all reviews, also those of deleted cards', async () => {
		const { look, grade, index } = await setup('a;;1 ^one\nb;;2 ^two');
		await grade('one', 4);
		index.removeNote('a.md');
		expect(look().stats.today.reviews).toBe(1);
	});
});
