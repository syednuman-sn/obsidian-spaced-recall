import { fnv1aMulberry32Rng, getFuzzRange } from 'ts-fsrs';

/** Whole days after a review on which the card may come due, both ends included. */
export interface DayWindow {
	min: number;
	max: number;
}

/** ts-fsrs keeps intervals shorter than this exact. */
const MIN_FUZZED_DAYS = 2.5;

/**
 * How far each grade's interval may move, using the FSRS fuzz ranges. Where
 * two grades' ranges would overlap they are split halfway, so a better grade
 * never brings a card back sooner. Null means the interval stays exact.
 *
 * `intervals` holds the exact intervals in days, from Again to Easy.
 */
export function fuzzWindows(intervals: readonly number[], elapsedDays: number, maximumInterval: number): (DayWindow | null)[] {
	return intervals.map((interval, i) => {
		if (interval < MIN_FUZZED_DAYS) return null;
		const range = getFuzzRange(interval, elapsedDays, maximumInterval);
		let min = Math.ceil(range.minInterval);
		let max = range.maxInterval;
		const lower = intervals[i - 1];
		const higher = intervals[i + 1];
		if (lower !== undefined) min = Math.max(min, Math.floor((lower + interval) / 2) + 1);
		if (higher !== undefined) max = Math.min(max, Math.floor((interval + higher) / 2));
		return { min: Math.min(min, max), max };
	});
}

/**
 * Picks a day in the window. `load` says how many cards are already due on a
 * day; the quietest day wins. The seed decides between equal days, or among
 * all of them when there is no `load`, so the same seed gives the same day on
 * every device.
 */
export function pickDay(window: DayWindow, seed: string, load?: (day: number) => number): number {
	let days: number[] = [];
	let least = Infinity;
	for (let day = window.min; day <= window.max; day++) {
		const count = load ? load(day) : 0;
		if (count < least) {
			least = count;
			days = [];
		}
		if (count === least) days.push(day);
	}
	return days[Math.floor(fnv1aMulberry32Rng(seed)() * days.length)] ?? window.min;
}
