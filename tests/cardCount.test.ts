import { describe, expect, it } from 'vitest';
import { cardCountLines } from '../src/commands/cardCount';

const stats = { notes: 2, cards: 8, twoWay: 2, emptyAnswers: 0, missingIds: 0, duplicateIds: 0 };
const summary = { new: 10, due: 0, later: 0, paused: 0, suspended: 0 };

describe('cardCountLines', () => {
	it('explains why there are more reviews than cards', () => {
		expect(cardCountLines(stats, summary)).toEqual([
			'8 cards in 2 notes',
			'10 reviews: 0 due today, 10 new, 0 later',
			'2 reversed cards count as two reviews each, one per direction.',
		]);
	});

	it('leaves out the explanation and empty counts when they do not apply', () => {
		expect(cardCountLines({ ...stats, notes: 1, cards: 1, twoWay: 0 }, { ...summary, new: 1 })).toEqual([
			'1 card in 1 note',
			'1 review: 0 due today, 1 new, 0 later',
		]);
	});

	it('explains why there are fewer reviews than cards', () => {
		const lines = cardCountLines({ ...stats, twoWay: 1, emptyAnswers: 3, missingIds: 1, duplicateIds: 1 }, { ...summary, new: 6, suspended: 1 });
		expect(lines).toEqual([
			'8 cards in 2 notes',
			'7 reviews: 0 due today, 6 new, 0 later, 1 suspended',
			'1 reversed card counts as two reviews, one per direction.',
			'2 cards need an ID before you can review them.',
			'3 cards have no answer yet.',
		]);
	});

	it('counts the cards that are paused by their deck', () => {
		expect(cardCountLines({ ...stats, twoWay: 0 }, { ...summary, new: 5, paused: 3 })[1]).toBe('8 reviews: 0 due today, 5 new, 0 later, 3 paused');
	});
});
