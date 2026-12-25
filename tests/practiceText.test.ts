import { describe, expect, it } from 'vitest';
import { choiceText, repeatText, resultText, secondsText, unansweredText } from '../src/practice/practiceText';

describe('practice texts', () => {
	it('say how much is chosen', () => {
		expect(choiceText(20, 3)).toBe('20 cards from 3 notes');
		expect(choiceText(1, 1)).toBe('1 card from 1 note');
		expect(choiceText(0, 0)).toBe('No cards selected');
	});

	it('say how it went', () => {
		expect(resultText(15, 20)).toBe('You knew 15 of 20 cards');
		expect(resultText(0, 5)).toBe('You knew 0 of 5 cards');
		expect(resultText(20, 20)).toBe('You knew all 20 cards');
		expect(resultText(2, 2)).toBe('You knew both cards');
		expect(resultText(1, 1)).toBe('You knew the card');
		expect(resultText(0, 1)).toBe('You missed the card');
	});

	it('offer the missed cards again', () => {
		expect(repeatText(5)).toBe('Repeat the 5 you missed');
		expect(repeatText(1)).toBe('Repeat the one you missed');
	});

	it('say what is left out, if anything', () => {
		expect(unansweredText(0)).toBe('');
		expect(unansweredText(1)).toBe('1 card is left out because it has no answer yet.');
		expect(unansweredText(3)).toBe('3 cards are left out because they have no answer yet.');
	});

	it('count down in whole seconds, with 1 as the last one', () => {
		expect([15_000, 14_001, 14_000, 100, 0].map(secondsText)).toEqual(['15 s', '15 s', '14 s', '1 s', '0 s']);
	});
});
