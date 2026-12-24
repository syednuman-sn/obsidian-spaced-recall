import { describe, expect, it } from 'vitest';
import { deckRef } from '../src/cards/decks';
import { DailyLimits, usedToday } from '../src/decks/dailyLimits';
import type { ReviewEntry } from '../src/storage/replay';

const inDecks = (...names: string[]) => names.map(deckRef);

/** Takes room for `n` cards of the same decks and says how many got it. */
function takeAll(limits: DailyLimits, n: number, decks: ReturnType<typeof inDecks>, through = decks): number {
	return Array.from({ length: n }, () => limits.take('newPerDay', decks, through)).filter(Boolean).length;
}

describe('DailyLimits', () => {
	it('has no limit unless a deck sets one', () => {
		expect(takeAll(new DailyLimits({}), 500, inDecks('dbms'))).toBe(500);
	});

	it('stops at the limit of the deck, counting what was already done today', () => {
		const limits = new DailyLimits({ dbms: { newPerDay: 5 } });
		limits.spend('newPerDay', inDecks('dbms'));
		expect(takeAll(limits, 10, inDecks('dbms'))).toBe(4);
		expect(takeAll(limits, 10, inDecks('os'))).toBe(10);
	});

	it('counts new cards and reviews apart', () => {
		const limits = new DailyLimits({ dbms: { newPerDay: 1, reviewsPerDay: 1 } });
		limits.spend('newPerDay', inDecks('dbms'));
		expect(limits.take('reviewsPerDay', inDecks('dbms'), inDecks('dbms'))).toBe(true);
	});

	it('allows none with a limit of zero', () => {
		expect(takeAll(new DailyLimits({ dbms: { newPerDay: 0 } }), 3, inDecks('dbms'))).toBe(0);
	});

	it('shares the limit of a deck among its sub-decks, which can have a lower one', () => {
		const limits = new DailyLimits({ dbms: { newPerDay: 5 }, 'dbms/joins': { newPerDay: 2 } });
		expect(takeAll(limits, 10, inDecks('dbms/joins'))).toBe(2);
		expect(takeAll(limits, 10, inDecks('dbms/keys'))).toBe(3);
		expect(takeAll(limits, 10, inDecks('dbms'))).toBe(0);
	});

	it('counts a card in two decks against both, and lets it through while one has room', () => {
		const limits = new DailyLimits({ dbms: { newPerDay: 1 }, viva: { newPerDay: 2 } });
		expect(takeAll(limits, 5, inDecks('dbms', 'viva'))).toBe(2);
		expect(takeAll(limits, 5, inDecks('viva'))).toBe(0);
	});

	it('looks only for room in the decks that bring the card up', () => {
		const limits = new DailyLimits({ dbms: { newPerDay: 1 } });
		expect(takeAll(limits, 5, inDecks('dbms', 'viva'), inDecks('dbms'))).toBe(1);
	});
});

describe('usedToday', () => {
	const now = new Date(2026, 0, 5, 9).getTime();
	const at = (day: number, hour: number): ReviewEntry => ({ t: new Date(2026, 0, day, hour).getTime(), rating: 3, device: 'dev' });

	it('counts a card first seen today as new, however often it came back', () => {
		expect(usedToday([at(5, 0), at(5, 8)], now)).toBe('newPerDay');
	});
	it('counts a card seen before today as a review', () => {
		expect(usedToday([at(4, 23), at(5, 1)], now)).toBe('reviewsPerDay');
	});
	it('counts nothing for a card not seen today', () => {
		expect(usedToday([at(4, 23)], now)).toBeNull();
		expect(usedToday([], now)).toBeNull();
	});
});
