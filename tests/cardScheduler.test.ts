import { describe, expect, it } from 'vitest';
import { FSRS6_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-6';
import { CardScheduler, createCardScheduler } from '../src/scheduling/cardScheduler';
import { DEFAULT_WEIGHTS } from '../src/scheduling/weights';
import { ReviewRating } from '../src/storage/events';
import { ReviewEntry } from '../src/storage/replay';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1, 9);
const base = { weights: DEFAULT_WEIGHTS, desiredRetention: 0.9, fuzz: false };

/** Reviews a card on the day it is due, once for each rating. */
function reviewsOnTime(s: CardScheduler, ratings: ReviewRating[], key = 'abc'): ReviewEntry[] {
	const reviews: ReviewEntry[] = [];
	for (const rating of ratings) reviews.push({ t: s.replay(key, reviews).dueAt ?? T0, rating, device: 'd' });
	return reviews;
}

describe('CardScheduler.replay', () => {
	it('reports a card with no reviews as new', async () => {
		const s = await createCardScheduler(base);
		expect(s.replay('abc', [])).toMatchObject({ phase: 'new', dueAt: null, reps: 0, lapses: 0 });
	});

	it('spaces a card further apart each time it is recalled', async () => {
		const s = await createCardScheduler(base);
		const intervals = [1, 2, 3].map((n) => s.replay('abc', reviewsOnTime(s, Array<ReviewRating>(n).fill(3))).intervalDays);
		expect(intervals[0]).toBeGreaterThan(1);
		expect(intervals[1]).toBeGreaterThan(intervals[0] ?? Infinity);
		expect(intervals[2]).toBeGreaterThan(intervals[1] ?? Infinity);
	});

	it('counts a lapse and brings the card back the same day', async () => {
		const s = await createCardScheduler(base);
		const reviews = reviewsOnTime(s, [3, 3, 1]);
		const state = s.replay('abc', reviews);
		expect(state).toMatchObject({ phase: 'relearning', reps: 3, lapses: 1, lastReviewAt: reviews[2]?.t });
		expect((state.dueAt ?? Infinity) - (reviews[2]?.t ?? 0)).toBeLessThan(DAY);
	});

	it('accepts two devices reviewing at the same moment', async () => {
		const s = await createCardScheduler(base);
		const twice: ReviewEntry[] = [{ t: T0, rating: 3, device: 'a' }, { t: T0, rating: 3, device: 'b' }];
		expect(s.replay('abc', twice).reps).toBe(2);
	});

	it('schedules with pasted FSRS-6 weights', async () => {
		const s = await createCardScheduler({ ...base, weights: [...FSRS6_DEFAULT_WEIGHTS] });
		// FSRS-6 takes a new card's stability for Good straight from the third weight.
		expect(s.replay('abc', [{ t: T0, rating: 3, device: 'd' }]).stability).toBeCloseTo(2.3065, 4);
	});

	it('gives shorter intervals for a higher target retention', async () => {
		const strict = await createCardScheduler({ ...base, desiredRetention: 0.97 });
		const relaxed = await createCardScheduler({ ...base, desiredRetention: 0.8 });
		const reviews = reviewsOnTime(strict, [3, 3, 3]);
		expect(strict.replay('abc', reviews).intervalDays).toBeLessThan(relaxed.replay('abc', reviews).intervalDays);
	});
});

describe('CardScheduler fuzz', () => {
	it('gives every device the same fuzzed date from the same log', async () => {
		const [a, b] = [await createCardScheduler({ ...base, fuzz: true }), await createCardScheduler({ ...base, fuzz: true })];
		const reviews = reviewsOnTime(a, [3, 3, 3]);
		expect(b.replay('abc', reviews)).toEqual(a.replay('abc', reviews));
	});

	it('spreads cards that share a history over several days', async () => {
		const plain = await createCardScheduler(base);
		const s = await createCardScheduler({ ...base, fuzz: true });
		const reviews = reviewsOnTime(plain, [3, 3, 3]);
		const days = new Set(Array.from({ length: 50 }, (_, i) => s.replay(`card${i}`, reviews).dueAt));
		expect(days.size).toBeGreaterThan(5);
	});

	it('keeps the due date that was logged when it fits the interval', async () => {
		const s = await createCardScheduler({ ...base, fuzz: true });
		const reviews = reviewsOnTime(await createCardScheduler(base), [3, 3, 3]);
		const last = reviews[2] as ReviewEntry;
		const window = s.outcomes(reviews.slice(0, 2), last.t)[2]?.window;
		for (const day of [window?.min ?? 0, window?.max ?? 0]) {
			const due = last.t + day * DAY;
			expect(s.replay('abc', [...reviews.slice(0, 2), { ...last, due }]).dueAt).toBe(due);
		}
	});

	it('ignores a logged due date that no longer fits, as after a merge from another device', async () => {
		const s = await createCardScheduler({ ...base, fuzz: true });
		const reviews = reviewsOnTime(s, [3, 3, 3]);
		const last = reviews[2] as ReviewEntry;
		const stale = [...reviews.slice(0, 2), { ...last, due: last.t + 900 * DAY }];
		expect(s.replay('abc', stale).dueAt).toBe(s.replay('abc', reviews).dueAt);
	});
});
