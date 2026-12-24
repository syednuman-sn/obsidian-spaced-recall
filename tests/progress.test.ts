import { describe, expect, it } from 'vitest';
import { isLeech, progressOf } from '../src/scheduling/progress';

const inReview = (intervalDays: number, lapses = 0) => ({ phase: 'review' as const, intervalDays, lapses });

describe('progressOf', () => {
	it('calls a card learned once it comes back after three weeks or more', () => {
		expect(progressOf(inReview(20.9))).toBe('review');
		expect(progressOf(inReview(21))).toBe('learned');
	});

	it('counts a forgotten card as learning again', () => {
		expect(progressOf({ phase: 'new', intervalDays: 0 })).toBe('new');
		expect(progressOf({ phase: 'learning', intervalDays: 0.01 })).toBe('learning');
		expect(progressOf({ phase: 'relearning', intervalDays: 0.01 })).toBe('learning');
	});
});

describe('isLeech', () => {
	it('is a card that was forgotten often enough', () => {
		expect(isLeech(inReview(3, 7), 8)).toBe(false);
		expect(isLeech(inReview(3, 8), 8)).toBe(true);
		expect(isLeech(inReview(3, 8), 9)).toBe(false);
		expect(isLeech({ phase: 'relearning', intervalDays: 0.01, lapses: 8 }, 8)).toBe(true);
	});

	it('is no longer one once it is learned', () => {
		expect(isLeech(inReview(20.9, 12), 8)).toBe(true);
		expect(isLeech(inReview(21, 12), 8)).toBe(false);
	});

	it('never says so when it is turned off', () => {
		expect(isLeech(inReview(1, 0), 0)).toBe(false);
		expect(isLeech(inReview(1, 50), 0)).toBe(false);
	});
});
