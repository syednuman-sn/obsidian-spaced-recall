import { describe, expect, it } from 'vitest';
import { deckRef } from '../src/cards/decks';
import { deckSummary, listDecks } from '../src/decks/deckList';
import type { DeckSettings } from '../src/decks/deckRules';

const card = (decks: string[], temporary = false) => ({ decks: decks.map(deckRef), temporary });

describe('listDecks', () => {
	it('lists every deck with the decks above it, and counts the cards of sub-decks too', () => {
		const rows = listDecks([card(['dbms/joins']), card(['dbms/joins'], true), card(['dbms']), card(['os'], true)]);
		expect(rows.map(({ name, depth, cards, temporary }) => [name, depth, cards, temporary])).toEqual([
			['dbms', 0, 3, 1],
			['dbms/joins', 1, 2, 1],
			['os', 0, 1, 1],
		]);
	});

	it('keeps sub-decks right after the deck they are in, and sorts numbers by value', () => {
		const names = ['week 10', 'dbms-2', 'dbms/joins', 'week 9', 'dbms'];
		expect(listDecks(names.map((name) => card([name]))).map((row) => row.name)).toEqual(['dbms', 'dbms/joins', 'dbms-2', 'week 9', 'week 10']);
	});

	it('keeps sub-decks together when two decks differ only in how a number is written', () => {
		const names = ['week 1', 'week 01', 'week 1/a', 'week 01/b'];
		expect(listDecks(names.map((name) => card([name]))).map((row) => row.name)).toEqual(['week 01', 'week 01/b', 'week 1', 'week 1/a']);
	});

	it('counts a card in two sub-decks once in the deck above them', () => {
		const rows = listDecks([card(['dbms/joins', 'dbms/keys'])]);
		expect(rows.map(({ name, cards }) => [name, cards])).toEqual([['dbms', 1], ['dbms/joins', 1], ['dbms/keys', 1]]);
	});

	it('joins decks that differ only in case, under the name seen first', () => {
		const rows = listDecks([card(['DBMS/Joins']), card(['dbms'])]);
		expect(rows.map(({ name, keys, cards }) => [name, keys, cards])).toEqual([
			['DBMS', ['dbms'], 2],
			['DBMS/Joins', ['dbms/joins', 'dbms'], 1],
		]);
	});

	it('puts the group for cards without a deck last', () => {
		expect(listDecks([card(['']), card(['zoology'])]).map((row) => row.name)).toEqual(['zoology', '']);
	});
});

describe('deckSummary', () => {
	const summary = (decks: Record<string, DeckSettings>, temporary = 0) => {
		const cards = Array.from({ length: 3 }, (_, i) => card(['dbms/joins'], i < temporary));
		const row = listDecks(cards).find(({ key }) => key === 'dbms/joins');
		return row && deckSummary(row, { decks, temporaryTag: 'sec' });
	};

	it('counts the cards, and how many are temporary', () => {
		expect(summary({})).toBe('3 cards');
		expect(summary({}, 1)).toBe('3 cards, 1 with #sec');
	});

	it('says when the temporary cards are paused, here or in the deck above', () => {
		expect(summary({ 'dbms/joins': { includeTemporary: false } }, 2)).toBe('3 cards, 2 with #sec paused');
		expect(summary({ dbms: { includeTemporary: false } }, 2)).toBe('3 cards, 2 with #sec paused');
	});

	it('names the settings of the deck itself', () => {
		const own = { desiredRetention: 0.95, newPerDay: 10, reviewsPerDay: 0, shuffleNew: true };
		expect(summary({ 'dbms/joins': own })).toBe('3 cards, 95% retention, 10 new a day, 0 reviews a day, new cards shuffled');
		expect(summary({ dbms: own })).toBe('3 cards');
	});
});
