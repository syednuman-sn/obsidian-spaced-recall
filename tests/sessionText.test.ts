import { describe, expect, it } from 'vitest';
import { countsText, pausedText, waitingText } from '../src/review/sessionText';

describe('countsText', () => {
	it('mentions learning and early cards only when there are any', () => {
		expect(countsText({ due: 3, new: 0, learning: 0, early: 0 })).toBe('3 due, 0 new');
		expect(countsText({ due: 0, new: 2, learning: 1, early: 9 })).toBe('0 due, 2 new, 1 learning, 9 early');
	});
});

describe('waitingText', () => {
	it('says which cards did not come up and why', () => {
		expect(waitingText({ overLimit: 3, notDue: 12 })).toBe("Over today's limits: 3. Not due yet: 12.");
		expect(waitingText({ overLimit: 0, notDue: 1 })).toBe('Not due yet: 1.');
		expect(waitingText({ overLimit: 0, notDue: 0 })).toBe('');
	});
});

describe('pausedText', () => {
	it('says why cards are paused', () => {
		expect(pausedText(4, 'sec')).toBe('Paused: 4. Their deck is off or leaves out #sec cards.');
		expect(pausedText(1, 'exam')).toBe('Paused: 1. Its deck is off or leaves out #exam cards.');
		expect(pausedText(0, 'sec')).toBe('');
	});

	it('does not mention a tag that is turned off', () => {
		expect(pausedText(2, '')).toBe('Paused: 2. Their deck is off.');
	});
});
