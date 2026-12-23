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
	it('treats a note title as plain text, not Markdown', () => {
		expect(cardText({ ...card, format: 'note', front: 'a *b* c' }, 'forward')).toMatchObject({ question: 'a *b* c', plainQuestion: true });
	});
});
