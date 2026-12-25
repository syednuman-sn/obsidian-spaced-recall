import { describe, expect, it } from 'vitest';
import { cardText } from '../src/review/cardText';

const card = { format: 'reversed' as const, front: 'Paris', back: 'Capital of France' };

describe('cardText', () => {
	it('asks the front of a card and answers with its back', () => {
		expect(cardText(card, 'forward')).toEqual({ question: 'Paris', answer: 'Capital of France', plainQuestion: false });
	});
	it('swaps them for the reverse side', () => {
		expect(cardText(card, 'reverse')).toEqual({ question: 'Capital of France', answer: 'Paris', plainQuestion: false });
	});
	it.each([
		['2. What is BCNF?', '2\\. What is BCNF?'],
		['1) First', '1\\) First'],
		['- minus', '\\- minus'],
		['> greater', '\\> greater'],
		['# hash', '\\# hash'],
		['*What* is **BCNF**?', '*What* is **BCNF**?'],
		['3NF and `x`', '3NF and `x`'],
	])('keeps a heading from turning into a list, quote or other heading when it is shown on its own: %j', (front, question) => {
		expect(cardText({ format: 'heading', front, back: '1. a' }, 'forward')).toEqual({ question, answer: '1. a', plainQuestion: false });
		expect(cardText({ format: 'basic', front, back: '1. a' }, 'forward').question).toBe(front);
	});
	it('treats a note title as plain text, not Markdown', () => {
		expect(cardText({ ...card, format: 'note', front: 'a *b* c' }, 'forward')).toMatchObject({ question: 'a *b* c', plainQuestion: true });
	});
});
