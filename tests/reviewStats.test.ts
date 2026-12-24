import { describe, expect, it } from 'vitest';
import { reviewStats } from '../src/dashboard/reviewStats';
import type { ReviewRating } from '../src/storage/events';

const NOW = new Date(2026, 2, 30, 12).getTime();

/** Reviews of one card: how many days ago, at which hour, and the grade. Each took 10 seconds. */
function card(...reviews: [daysAgo: number, hour: number, rating: ReviewRating][]) {
	return { reviews: reviews.map(([daysAgo, hour, rating]) => ({ t: new Date(2026, 2, 30 - daysAgo, hour).getTime(), rating, durationMs: 10_000, device: 'phone' })) };
}

describe('reviewStats', () => {
	it('counts the reviews of today, 7 days, 30 days and all time, today included', () => {
		const stats = reviewStats([card([40, 9, 3], [30, 9, 3], [29, 9, 3], [7, 9, 3], [6, 9, 3], [0, 0, 3])], NOW);
		expect([stats.today.reviews, stats.week.reviews, stats.month.reviews, stats.all.reviews]).toEqual([1, 2, 4, 6]);
	});

	it('goes by the first answer of a day, to a card seen on an earlier day', () => {
		const forgotten = card([3, 9, 3], [0, 9, 1], [0, 10, 3], [0, 11, 3]);
		const remembered = card([3, 9, 3], [0, 9, 2]);
		const stats = reviewStats([forgotten, remembered], NOW);
		expect(stats.today).toMatchObject({ reviews: 4, remembered: 0.5 });
		expect(stats.week).toMatchObject({ reviews: 6, remembered: 0.5 });
	});

	it('does not know how much was remembered of cards that are new', () => {
		expect(reviewStats([card([0, 9, 1], [0, 10, 3])], NOW).today.remembered).toBeNull();
		expect(reviewStats([], NOW).all).toEqual({ reviews: 0, remembered: null, timeMs: 0, newCards: 0 });
	});

	it('counts each card as new once, on the day it was first seen', () => {
		const stats = reviewStats([card([8, 9, 3], [0, 9, 3]), card([0, 9, 1], [0, 9, 3])], NOW);
		expect([stats.today.newCards, stats.week.newCards, stats.month.newCards]).toEqual([1, 1, 2]);
	});

	it('adds up the time, for the reviews that have one', () => {
		const untimed = { reviews: [{ t: NOW, rating: 3 as const, device: 'phone' }] };
		expect(reviewStats([card([0, 9, 3], [0, 10, 3]), untimed], NOW).today.timeMs).toBe(20_000);
	});
});
