import { describe, expect, it } from 'vitest';
import { fuzzWindows, pickDay } from '../src/scheduling/fuzz';

const MAX = 36500;

describe('fuzzWindows', () => {
	it('spreads a long interval around its base', () => {
		const good = fuzzWindows([1, 20, 50, 100], 10, MAX)[2];
		// ts-fsrs allows 50 days to move by about 4.5 either way.
		expect(good).toEqual({ min: 46, max: 54 });
	});

	it('leaves short intervals exact', () => {
		expect(fuzzWindows([0.01, 1, 2.4, 8], 0, MAX).slice(0, 3)).toEqual([null, null, null]);
	});

	it('never lets the windows of neighbouring grades overlap', () => {
		const windows = fuzzWindows([9.2, 10.4, 11.6, 12.9], 5.3, MAX);
		for (let i = 1; i < windows.length; i++) {
			expect(windows[i]?.min).toBeGreaterThan(windows[i - 1]?.max ?? Infinity);
		}
		for (const w of windows) expect(w?.max).toBeGreaterThanOrEqual(w?.min ?? Infinity);
	});

	it('uses whole days even when the time since the last review is fractional', () => {
		for (const w of fuzzWindows([3, 6.3, 13.7, 21.2], 12.4, MAX)) expect(Number.isInteger(w?.min)).toBe(true);
	});

	it('stays under the maximum interval', () => {
		expect(fuzzWindows([90, 100, 100, 100], 80, 100)[3]).toEqual({ min: 100, max: 100 });
	});
});

describe('pickDay', () => {
	it('gives the same day for the same seed, and spreads different seeds over the window', () => {
		const window = { min: 10, max: 14 };
		expect(pickDay(window, 'abc:3')).toBe(pickDay(window, 'abc:3'));
		const days = new Set(Array.from({ length: 200 }, (_, i) => pickDay(window, `card${i}:3`)));
		expect([...days].sort((a, b) => a - b)).toEqual([10, 11, 12, 13, 14]);
	});

	it('picks the day with the fewest cards due', () => {
		const load = (day: number) => (day === 12 ? 1 : 5);
		for (let i = 0; i < 20; i++) expect(pickDay({ min: 10, max: 14 }, `c${i}`, load)).toBe(12);
	});

	it('chooses among equally quiet days by seed', () => {
		const load = (day: number) => (day % 2 === 0 ? 0 : 3);
		const days = new Set(Array.from({ length: 100 }, (_, i) => pickDay({ min: 10, max: 14 }, `c${i}`, load)));
		expect([...days].sort((a, b) => a - b)).toEqual([10, 12, 14]);
	});
});
