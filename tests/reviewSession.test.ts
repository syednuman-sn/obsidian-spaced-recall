import { describe, expect, it } from 'vitest';
import { CardIndex } from '../src/cards/cardIndex';
import { indexNote } from '../src/cards/noteCards';
import { cardsInDecks } from '../src/decks/deckCards';
import { ReviewSession } from '../src/review/session';
import { ReviewScheduler } from '../src/scheduling/reviewScheduler';
import { DEFAULT_SETTINGS, SpacedRecallSettings } from '../src/settings';
import { ReviewStore } from '../src/storage/reviewStore';
import { MemoryAdapter } from './mocks/memoryAdapter';

const MIN = 60_000;
const DAY = 86_400_000;
const T0 = new Date(2026, 0, 5, 9).getTime();

async function setup(text: string, decks: SpacedRecallSettings['decks'] = {}) {
	const time = { now: T0 };
	const settings: SpacedRecallSettings = { ...DEFAULT_SETTINGS, decks };
	const index = new CardIndex();
	const setNote = (body: string, path = 'a.md') =>
		index.setNote(path, indexNote(body, { path, title: 'a', tags: [], frontmatter: null, editedAt: T0 }, settings));
	setNote(text);
	const adapter = new MemoryAdapter();
	const store = new ReviewStore(adapter, () => adapter.vaultFiles(), '.plugin', 'phone', () => time.now);
	const scheduler = new ReviewScheduler(store, () => settings, cardsInDecks(index, () => settings), () => time.now);
	await scheduler.configure();
	const session = new ReviewSession(index, scheduler, () => settings, () => time.now);
	return { time, settings, index, setNote, adapter, store, scheduler, session };
}

/** Grades the current card and returns the key it had. */
async function answer(session: ReviewSession, rating: 1 | 2 | 3 | 4) {
	const key = session.current?.key;
	session.reveal();
	await session.grade(rating);
	return key;
}

/** Answers Easy, which leaves no learning steps, until nothing is left. Returns the keys in order. */
async function answerAll(session: ReviewSession): Promise<string[]> {
	const keys: string[] = [];
	while (session.current && keys.length < 100) keys.push((await answer(session, 4)) ?? '');
	return keys;
}

const DECKS = 'a;;1 #review/dbms ^one\nb;;2 #review/dbms/joins ^two\nc;;3 #review/os ^three\nd;;4 ^four';

describe('ReviewSession order', () => {
	it('shows due cards before new ones, longest overdue first', async () => {
		const { session, scheduler, time } = await setup('n;;x ^new\na;;x ^late\nb;;x ^later');
		await scheduler.grade('later', 4);
		await scheduler.grade('late', 3);
		time.now = T0 + 90 * DAY;
		session.start();
		expect(session.counts()).toEqual({ due: 2, new: 1, learning: 0, early: 0 });
		expect([await answer(session, 4), await answer(session, 4), await answer(session, 4)]).toEqual(['late', 'later', 'new']);
		expect(session.current).toBeNull();
		expect(session.reviewed).toBe(3);
	});

	it('asks both directions of a reversed card, with another card in between', async () => {
		const { session } = await setup('a;;;x ^one\nb;;y ^two');
		session.start();
		expect([await answer(session, 4), await answer(session, 4), await answer(session, 4)]).toEqual(['one', 'two', 'one:rev']);
	});

	it('includes cards with no answer yet, but not the empty side of a reversed one', async () => {
		const { session } = await setup('a;; ^one\nb;;; ^two');
		session.start();
		expect([await answer(session, 4), await answer(session, 4), session.current]).toEqual(['one', 'two', null]);
	});

	it('leaves out suspended cards', async () => {
		const { session, store } = await setup('a;;x ^one');
		await store.record({ type: 'suspend', card: 'one' });
		session.start();
		expect(session.current).toBeNull();
	});

	it('brings a forgotten card back once its step is over, ahead of new cards', async () => {
		const { session, time } = await setup('a;;x ^one\nb;;y ^two\nc;;z ^three');
		session.start();
		await answer(session, 1);
		time.now += 2 * MIN;
		expect(await answer(session, 4)).toBe('two');
		expect(session.current?.key).toBe('one');
	});

	it('shows a learning card a little early when nothing else is left', async () => {
		const { session } = await setup('a;;x ^one');
		session.start();
		await answer(session, 1);
		expect(session.current?.key).toBe('one');
		expect(session.counts()).toEqual({ due: 0, new: 0, learning: 1, early: 0 });
	});

	it('says when the next learning card is due if that is too far off', async () => {
		const { session, scheduler } = await setup('a;;x ^one');
		await scheduler.grade('one', 2);
		const { dueAt } = scheduler.get('one');
		session.start();
		expect(session.current).toBeNull();
		expect(session.nextDueAt()).toBe(dueAt);
	});
});

describe('ReviewSession on some of the cards', () => {
	it('stays inside one deck and its sub-decks', async () => {
		const { session } = await setup(DECKS);
		session.start({ deck: 'dbms', filter: 'all' });
		expect(session.counts()).toMatchObject({ new: 2 });
		expect(await answerAll(session)).toEqual(['one', 'two']);
		session.start({ deck: '', filter: 'all' });
		expect(await answerAll(session)).toEqual(['four']);
	});

	it('leaves out a deck that is off, with its sub-decks', async () => {
		const { session } = await setup(DECKS, { dbms: { active: false } });
		session.start();
		expect(await answerAll(session)).toEqual(['three', 'four']);
		session.start({ deck: 'dbms', filter: 'all' });
		expect(session.current).toBeNull();
		expect(session.rest()).toEqual({ overLimit: 0, notDue: 0, paused: 2 });
	});

	it('goes by the settings of its own deck for temporary cards in several decks', async () => {
		const { session } = await setup('a;;1 #review/dbms #review/viva #sec ^one', { dbms: { includeTemporary: false } });
		session.start({ deck: 'dbms', filter: 'all' });
		expect(session.current).toBeNull();
		session.start({ deck: 'viva', filter: 'all' });
		expect(session.current?.key).toBe('one');
		session.start();
		expect(session.current?.key).toBe('one');
	});

	it('can ask only the temporary cards of a deck', async () => {
		const { session } = await setup('a;;1 #review/dbms #sec ^one\nb;;2 #review/dbms ^two\nc;;3 #review/os #sec ^three');
		session.start({ deck: 'dbms', filter: 'temporary' });
		expect(await answerAll(session)).toEqual(['one']);
		session.start({ deck: null, filter: 'temporary' });
		expect(await answerAll(session)).toEqual(['three']);
	});

	it('starts its count of reviews again when the cards change', async () => {
		const { session } = await setup(DECKS);
		session.start();
		await answer(session, 4);
		expect(session.reviewed).toBe(1);
		session.start({ deck: 'os', filter: 'all' });
		expect(session.reviewed).toBe(0);
	});
});

describe('ReviewSession daily limits', () => {
	const FIVE = ['a', 'b', 'c', 'd', 'e'].map((key) => `${key};;x #review/dbms ^${key}`).join('\n');

	it('stop new cards for the day, and allow as many again the next day', async () => {
		const { session, time } = await setup(FIVE, { dbms: { newPerDay: 2 } });
		session.start();
		expect(session.counts()).toMatchObject({ new: 2 });
		expect(await answerAll(session)).toEqual(['a', 'b']);
		expect(session.rest()).toEqual({ overLimit: 3, notDue: 0, paused: 0 });
		time.now += DAY;
		session.refresh();
		expect(await answerAll(session)).toEqual(['c', 'd']);
	});

	it('stop reviews for the day, longest overdue first', async () => {
		const { session, scheduler, time } = await setup(FIVE, { dbms: { reviewsPerDay: 2, newPerDay: 0 } });
		for (const key of ['e', 'c', 'a']) {
			await scheduler.grade(key, 4);
			time.now += 10 * DAY;
		}
		time.now += 90 * DAY;
		session.start();
		expect(session.counts()).toMatchObject({ due: 2, new: 0 });
		expect(await answerAll(session)).toEqual(['e', 'c']);
	});

	it('count what was answered today in the deck, whatever the session was about', async () => {
		const { session } = await setup(`${FIVE}\ns;;x #review/dbms #sec ^s`, { dbms: { newPerDay: 2 } });
		session.start({ deck: 'dbms', filter: 'temporary' });
		expect(await answerAll(session)).toEqual(['s']);
		session.start();
		expect(await answerAll(session)).toEqual(['a']);
	});

	it('never hold back a card that is still being learned', async () => {
		const { session, time } = await setup(FIVE, { dbms: { newPerDay: 1, reviewsPerDay: 0 } });
		session.start();
		await answer(session, 1);
		time.now += 5 * MIN;
		session.refresh();
		expect(session.current?.key).toBe('a');
	});
});

describe('ReviewSession going on early', () => {
	const THREE = 'a;;x #review/dbms ^a\nb;;x #review/dbms ^b\nc;;x #review/dbms ^c';
	const dbms = { deck: 'dbms', filter: 'all' } as const;

	it('asks the cards over the limit and those not due yet, each once', async () => {
		const { session, scheduler, time } = await setup(THREE, { dbms: { newPerDay: 0 } });
		await scheduler.grade('c', 4);
		await scheduler.grade('a', 3);
		time.now += DAY;
		session.start(dbms);
		expect(session.current).toBeNull();
		expect(session.rest()).toEqual({ overLimit: 1, notDue: 2, paused: 0 });
		session.continueEarly();
		expect(session.counts()).toEqual({ due: 0, new: 0, learning: 0, early: 3 });
		expect(await answerAll(session)).toEqual(['b', 'a', 'c']);
		expect(session.rest()).toEqual({ overLimit: 0, notDue: 0, paused: 0 });
		expect(session.reviewed).toBe(3);
	});

	it('does not offer the cards of this session again until the next day', async () => {
		const { session, time } = await setup(THREE);
		session.start(dbms);
		await answerAll(session);
		expect(session.rest()).toMatchObject({ notDue: 0 });
		time.now += DAY;
		session.refresh();
		expect(session.rest()).toMatchObject({ notDue: 3 });
	});

	it('asks again before going early another time', async () => {
		const { session, scheduler, time } = await setup(THREE);
		for (const key of ['a', 'b', 'c']) await scheduler.grade(key, 4);
		time.now += DAY;
		session.start(dbms);
		session.continueEarly();
		await answerAll(session);
		time.now += DAY;
		session.refresh();
		expect(session.current).toBeNull();
	});

	it('is only for the cards over a limit when the session is about everything', async () => {
		const { session, scheduler, time } = await setup(THREE, { dbms: { newPerDay: 0 } });
		await scheduler.grade('a', 4);
		time.now += DAY;
		session.start();
		expect(session.rest()).toEqual({ overLimit: 2, notDue: 0, paused: 0 });
		session.continueEarly();
		expect(await answerAll(session)).toEqual(['b', 'c']);
	});

	it('still brings back a card that was forgotten', async () => {
		const { session, scheduler, time } = await setup(THREE);
		for (const key of ['a', 'b', 'c']) await scheduler.grade(key, 4);
		time.now += DAY;
		session.start(dbms);
		session.continueEarly();
		const first = await answer(session, 1);
		time.now += 40 * MIN;
		await answer(session, 4);
		expect(session.current?.key).toBe(first);
	});
});

describe('ReviewSession order of new cards', () => {
	const keys = Array.from({ length: 12 }, (_, i) => `k${i}`);
	const deck = (name: string, some: string[]) => some.map((key) => `${key};;x #review/${name} ^${key}`).join('\n');

	it('is random for a deck set to that, and stays the same during the day', async () => {
		const { session, time } = await setup(deck('dbms', keys), { dbms: { shuffleNew: true } });
		session.start();
		const planned = (await setup(deck('dbms', keys), { dbms: { shuffleNew: true } })).session;
		planned.start();
		const first = await answerAll(planned);
		expect(first).not.toEqual(keys);
		expect([...first].sort()).toEqual([...keys].sort());
		time.now += 60 * MIN;
		expect(await answerAll(session)).toEqual(first);
	});

	it('changes from day to day', async () => {
		const today = await setup(deck('dbms', keys), { dbms: { shuffleNew: true } });
		today.session.start();
		const tomorrow = await setup(deck('dbms', keys), { dbms: { shuffleNew: true } });
		tomorrow.time.now += DAY;
		tomorrow.session.start();
		expect(await answerAll(tomorrow.session)).not.toEqual(await answerAll(today.session));
	});

	it('leaves the cards of other decks where they are', async () => {
		const mixed = keys.map((key, i) => `${key};;x #review/${i % 2 ? 'dbms' : 'os'} ^${key}`).join('\n');
		const { session } = await setup(mixed, { dbms: { shuffleNew: true } });
		session.start();
		const order = await answerAll(session);
		expect(order.filter((_, i) => i % 2 === 0)).toEqual(keys.filter((_, i) => i % 2 === 0));
		expect(order).not.toEqual(keys);
	});
});

describe('ReviewSession grading', () => {
	it('grades only after the answer is shown', async () => {
		const { session, scheduler } = await setup('a;;x ^one');
		session.start();
		expect(await session.grade(3)).toBe(false);
		expect(scheduler.get('one').reps).toBe(0);
	});

	it('takes a double key press as one grade', async () => {
		const { session, store } = await setup('a;;x ^one\nb;;y ^two');
		session.start();
		session.reveal();
		await Promise.all([session.grade(3), session.grade(3)]);
		expect(store.get('one')?.reviews).toHaveLength(1);
		expect(store.get('two')).toBeUndefined();
	});

	it('logs the time taken, up to a limit', async () => {
		const { session, store, time } = await setup('a;;x ^one\nb;;y ^two');
		session.start();
		time.now += 4000;
		await answer(session, 4);
		time.now += 60 * MIN;
		await answer(session, 4);
		expect(store.get('one')?.reviews[0]?.durationMs).toBe(4000);
		expect(store.get('two')?.reviews[0]?.durationMs).toBe(MIN);
	});

	it('stays on the card if the review could not be saved', async () => {
		const { session, adapter } = await setup('a;;x ^one');
		session.start();
		session.reveal();
		const append = adapter.append.bind(adapter);
		adapter.append = () => Promise.reject(new Error('disk full'));
		await expect(session.grade(3)).rejects.toThrow('disk full');
		expect(session.current?.key).toBe('one');
		adapter.append = append;
		expect(await session.grade(4)).toBe(true);
	});
});

describe('ReviewSession.undo', () => {
	it('brings the last card back with its answer, to be graded again', async () => {
		const { session, store } = await setup('a;;x ^one\nb;;y ^two');
		session.start();
		await answer(session, 1);
		expect(session.current?.key).toBe('two');

		expect(await session.undo()).toBe(true);
		expect(session.current?.key).toBe('one');
		expect(session.revealed).toBe(true);
		expect(session.reviewed).toBe(0);
		expect(session.counts()).toEqual({ due: 0, new: 2, learning: 0, early: 0 });

		await session.grade(4);
		expect(store.get('one')?.reviews.map((r) => r.rating)).toEqual([4]);
		expect(session.current?.key).toBe('two');
		expect(session.revealed).toBe(false);
	});

	it('goes back one grade at a time, as far as the start of the session', async () => {
		const { session } = await setup('a;;x ^one\nb;;y ^two');
		session.start();
		expect(session.canUndo).toBe(false);
		await answerAll(session);
		expect(session.canUndo).toBe(true);
		await session.undo();
		expect(session.current?.key).toBe('two');
		await session.undo();
		expect(session.current?.key).toBe('one');
		expect(session.canUndo).toBe(false);
		expect(await session.undo()).toBe(false);
	});

	it('takes back only one grade if asked twice at once', async () => {
		const { session, store } = await setup('a;;x ^one\nb;;y ^two');
		session.start();
		await answerAll(session);
		expect(await Promise.all([session.undo(), session.undo()])).toEqual([true, false]);
		expect(session.current?.key).toBe('two');
		expect(store.get('one')?.reviews).toHaveLength(1);
	});

	it('is only about grades from the session that is open', async () => {
		const { session } = await setup(DECKS);
		session.start();
		await answer(session, 4);
		session.start({ deck: 'os', filter: 'all' });
		expect(await session.undo()).toBe(false);
	});

	it('brings back a card that came up early, and goes on with the others', async () => {
		const { session } = await setup('a;;x #review/os ^a\nb;;x #review/os ^b', { os: { newPerDay: 0 } });
		session.start();
		session.continueEarly();
		expect(await answerAll(session)).toEqual(['a', 'b']);
		await session.undo();
		await session.undo();
		expect(session.current?.key).toBe('a');
		expect(session.counts()).toMatchObject({ early: 2 });
		expect(await answerAll(session)).toEqual(['a', 'b']);
	});

	it('gives back the place that the card took in the daily limit', async () => {
		const { session } = await setup('a;;x #review/os ^a\nb;;x #review/os ^b', { os: { newPerDay: 1 } });
		session.start();
		await answer(session, 4);
		expect(session.current).toBeNull();
		await session.undo();
		expect(session.current?.key).toBe('a');
	});

	it('logs the time that the first attempt took as well', async () => {
		const { session, store, time } = await setup('a;;x ^one\nb;;y ^two');
		session.start();
		time.now += 4000;
		await answer(session, 1);
		time.now += 60 * MIN;
		await session.undo();
		time.now += 1500;
		await session.grade(3);
		expect(store.get('one')?.reviews[0]?.durationMs).toBe(5500);
	});

	it('goes on with the next card if the last one is gone', async () => {
		const { session, store, setNote } = await setup('a;;x ^one\nb;;y ^two');
		session.start();
		await answer(session, 1);
		setNote('b;;y ^two');
		expect(await session.undo()).toBe(true);
		expect(store.get('one')?.reviews ?? []).toEqual([]);
		expect(session.current?.key).toBe('two');
		expect(session.revealed).toBe(false);
	});

	it('changes nothing if it could not be saved', async () => {
		const { session, store, adapter } = await setup('a;;x ^one\nb;;y ^two');
		session.start();
		await answer(session, 1);
		adapter.append = () => Promise.reject(new Error('disk full'));
		await expect(session.undo()).rejects.toThrow('disk full');
		expect(store.get('one')?.reviews).toHaveLength(1);
		expect(session.current?.key).toBe('two');
		expect(session.canUndo).toBe(true);
	});
});

describe('ReviewSession.refresh', () => {
	it('picks up an edited answer and keeps it shown', async () => {
		const { session, setNote } = await setup('a;; ^one');
		session.start();
		session.reveal();
		setNote('a;;now answered ^one');
		expect(session.refresh()).toBe(true);
		expect(session.current?.card.back).toBe('now answered');
		expect(session.revealed).toBe(true);
	});

	it('reports no change when the card is the same', async () => {
		const { session, setNote } = await setup('a;;x ^one');
		session.start();
		setNote('a;;x ^one\nother text');
		expect(session.refresh()).toBe(false);
	});

	it('moves on when the card was deleted, and picks up new cards when idle', async () => {
		const { session, setNote } = await setup('a;;x ^one');
		session.start();
		session.reveal();
		setNote('');
		expect(session.refresh()).toBe(true);
		expect(session.current).toBeNull();
		setNote('b;;y ^two');
		expect(session.refresh()).toBe(true);
		expect(session.current?.key).toBe('two');
		expect(session.revealed).toBe(false);
	});

	it('moves on when the deck of the card is turned off', async () => {
		const { session, settings } = await setup(DECKS);
		session.start();
		session.reveal();
		settings.decks = { dbms: { active: false } };
		expect(session.refresh()).toBe(true);
		expect(session.current?.key).toBe('three');
		expect(session.revealed).toBe(false);
	});

	it('moves on when the card leaves the deck of the session', async () => {
		const { session, setNote } = await setup('a;;1 #review/dbms ^one\nb;;2 #review/dbms ^two');
		session.start({ deck: 'dbms', filter: 'all' });
		setNote('a;;1 #review/os ^one\nb;;2 #review/dbms ^two');
		expect(session.refresh()).toBe(true);
		expect(session.current?.key).toBe('two');
	});

	it('moves on when a new limit holds the card back', async () => {
		const { session, settings } = await setup(DECKS);
		session.start({ deck: 'os', filter: 'all' });
		settings.decks = { os: { newPerDay: 0 } };
		expect(session.refresh()).toBe(true);
		expect(session.current).toBeNull();
		expect(session.rest()).toEqual({ overLimit: 1, notDue: 0, paused: 0 });
	});

	it('moves on when the card was answered on another device', async () => {
		const { session, scheduler } = await setup('a;;1 ^one\nb;;2 ^two');
		session.start();
		session.reveal();
		await scheduler.grade('one', 4);
		expect(session.refresh()).toBe(true);
		expect(session.current?.key).toBe('two');
		expect(session.revealed).toBe(false);
	});

	it('stays on the last card of the day when others are added before it', async () => {
		const { session, setNote } = await setup('b;;2 #review/os ^two', { os: { newPerDay: 1 } });
		session.start();
		setNote('a;;1 #review/os ^one\nb;;2 #review/os ^two');
		expect(session.refresh()).toBe(false);
		expect(session.current?.key).toBe('two');
		// A new session goes by the order of the notes again.
		session.start();
		expect(session.current?.key).toBe('one');
	});

	it('stays on a card that comes up early', async () => {
		const { session } = await setup('a;;1 #review/os ^one', { os: { newPerDay: 0 } });
		session.start();
		session.continueEarly();
		expect(session.refresh()).toBe(false);
		expect(session.current?.key).toBe('one');
	});

	it('stays on a card that is still being learned', async () => {
		const { session } = await setup('a;;1 ^one');
		session.start();
		await answer(session, 1);
		expect(session.refresh()).toBe(false);
		expect(session.current?.key).toBe('one');
	});

	it('says when the decks or the temporary mark of the card changed', async () => {
		const { session, setNote } = await setup('a;;1 #review/dbms ^one');
		session.start();
		setNote('a;;1 #review/dbms #sec ^one');
		expect(session.refresh()).toBe(true);
		setNote('a;;1 #review/os #sec ^one');
		expect(session.refresh()).toBe(true);
		expect(session.refresh()).toBe(false);
	});
});
