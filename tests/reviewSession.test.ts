import { describe, expect, it } from 'vitest';
import { CardIndex } from '../src/cards/cardIndex';
import { indexNote } from '../src/cards/noteCards';
import { ReviewSession } from '../src/review/session';
import { ReviewScheduler } from '../src/scheduling/reviewScheduler';
import { DEFAULT_SETTINGS } from '../src/settings';
import { ReviewStore } from '../src/storage/reviewStore';
import { MemoryAdapter } from './mocks/memoryAdapter';

const MIN = 60_000;
const DAY = 86_400_000;
const T0 = new Date(2026, 0, 5, 9).getTime();

async function setup(text: string) {
	const time = { now: T0 };
	const index = new CardIndex();
	const setNote = (body: string) =>
		index.setNote('a.md', indexNote(body, { path: 'a.md', title: 'a', tags: [], frontmatter: null }, DEFAULT_SETTINGS));
	setNote(text);
	const adapter = new MemoryAdapter();
	const store = new ReviewStore(adapter, 'p', 'dev', () => time.now);
	const scheduler = new ReviewScheduler(store, () => DEFAULT_SETTINGS, () => index.sideKeys(), () => time.now);
	await scheduler.configure();
	const session = new ReviewSession(index, scheduler, () => time.now);
	return { time, index, setNote, adapter, store, scheduler, session };
}

/** Grades the current card and returns the key it had. */
async function answer(session: ReviewSession, rating: 1 | 2 | 3 | 4) {
	const key = session.current?.key;
	session.reveal();
	await session.grade(rating);
	return key;
}

describe('ReviewSession order', () => {
	it('shows due cards before new ones, longest overdue first', async () => {
		const { session, scheduler, time } = await setup('n;;x ^new\na;;x ^late\nb;;x ^later');
		await scheduler.grade('later', 4);
		await scheduler.grade('late', 3);
		time.now = T0 + 90 * DAY;
		session.advance();
		expect(session.counts()).toEqual({ due: 2, new: 1, learning: 0 });
		expect([await answer(session, 4), await answer(session, 4), await answer(session, 4)]).toEqual(['late', 'later', 'new']);
		expect(session.current).toBeNull();
		expect(session.reviewed).toBe(3);
	});

	it('asks both directions of a reversed card, with another card in between', async () => {
		const { session } = await setup('a;;;x ^one\nb;;y ^two');
		session.advance();
		expect([await answer(session, 4), await answer(session, 4), await answer(session, 4)]).toEqual(['one', 'two', 'one:rev']);
	});

	it('includes cards with no answer yet, but not the empty side of a reversed one', async () => {
		const { session } = await setup('a;; ^one\nb;;; ^two');
		session.advance();
		expect([await answer(session, 4), await answer(session, 4), session.current]).toEqual(['one', 'two', null]);
	});

	it('leaves out suspended cards', async () => {
		const { session, store } = await setup('a;;x ^one');
		await store.record({ type: 'suspend', card: 'one' });
		session.advance();
		expect(session.current).toBeNull();
	});

	it('brings a forgotten card back once its step is over, ahead of new cards', async () => {
		const { session, time } = await setup('a;;x ^one\nb;;y ^two\nc;;z ^three');
		session.advance();
		await answer(session, 1);
		time.now += 2 * MIN;
		expect(await answer(session, 4)).toBe('two');
		expect(session.current?.key).toBe('one');
	});

	it('shows a learning card a little early when nothing else is left', async () => {
		const { session } = await setup('a;;x ^one');
		session.advance();
		await answer(session, 1);
		expect(session.current?.key).toBe('one');
		expect(session.counts()).toEqual({ due: 0, new: 0, learning: 1 });
	});

	it('says when the next learning card is due if that is too far off', async () => {
		const { session, scheduler } = await setup('a;;x ^one');
		await scheduler.grade('one', 2);
		const { dueAt } = scheduler.get('one');
		session.advance();
		expect(session.current).toBeNull();
		expect(session.nextDueAt()).toBe(dueAt);
	});
});

describe('ReviewSession grading', () => {
	it('grades only after the answer is shown', async () => {
		const { session, scheduler } = await setup('a;;x ^one');
		session.advance();
		expect(await session.grade(3)).toBe(false);
		expect(scheduler.get('one').reps).toBe(0);
	});

	it('takes a double key press as one grade', async () => {
		const { session, store } = await setup('a;;x ^one\nb;;y ^two');
		session.advance();
		session.reveal();
		await Promise.all([session.grade(3), session.grade(3)]);
		expect(store.get('one')?.reviews).toHaveLength(1);
		expect(store.get('two')).toBeUndefined();
	});

	it('logs the time taken, up to a limit', async () => {
		const { session, store, time } = await setup('a;;x ^one\nb;;y ^two');
		session.advance();
		time.now += 4000;
		await answer(session, 4);
		time.now += 60 * MIN;
		await answer(session, 4);
		expect(store.get('one')?.reviews[0]?.durationMs).toBe(4000);
		expect(store.get('two')?.reviews[0]?.durationMs).toBe(MIN);
	});

	it('stays on the card if the review could not be saved', async () => {
		const { session, adapter } = await setup('a;;x ^one');
		session.advance();
		session.reveal();
		const append = adapter.append.bind(adapter);
		adapter.append = () => Promise.reject(new Error('disk full'));
		await expect(session.grade(3)).rejects.toThrow('disk full');
		expect(session.current?.key).toBe('one');
		adapter.append = append;
		expect(await session.grade(4)).toBe(true);
	});
});

describe('ReviewSession.refresh', () => {
	it('picks up an edited answer and keeps it shown', async () => {
		const { session, setNote } = await setup('a;; ^one');
		session.advance();
		session.reveal();
		setNote('a;;now answered ^one');
		expect(session.refresh()).toBe(true);
		expect(session.current?.card.back).toBe('now answered');
		expect(session.revealed).toBe(true);
	});

	it('reports no change when the card is the same', async () => {
		const { session, setNote } = await setup('a;;x ^one');
		session.advance();
		setNote('a;;x ^one\nother text');
		expect(session.refresh()).toBe(false);
	});

	it('moves on when the card was deleted, and picks up new cards when idle', async () => {
		const { session, setNote } = await setup('a;;x ^one');
		session.advance();
		session.reveal();
		setNote('');
		expect(session.refresh()).toBe(true);
		expect(session.current).toBeNull();
		setNote('b;;y ^two');
		expect(session.refresh()).toBe(true);
		expect(session.current?.key).toBe('two');
		expect(session.revealed).toBe(false);
	});
});
