import { describe, expect, it } from 'vitest';
import { deckRef, NO_DECK } from '../src/cards/decks';
import { changeDeck, DeckSettings, deckSettings, isDeckOn, isShuffled, openDecks, retentionFor } from '../src/decks/deckRules';

const card = (names: string[], temporary = false) => ({ decks: names.map(deckRef), temporary });

describe('openDecks', () => {
	const open = (names: string[], decks: Record<string, DeckSettings>, temporary = false) => openDecks(card(names, temporary), decks).map((d) => d.name);

	it('holds every deck of a card while none is turned off', () => {
		expect(open(['DBMS', 'viva'], {})).toEqual(['DBMS', 'viva']);
	});

	it('pauses the sub-decks of a deck that is off, but not the decks above it', () => {
		const decks = { 'uni/dbms': { active: false } };
		expect(open(['uni/dbms/joins'], decks)).toEqual([]);
		expect(open(['uni/os'], decks)).toEqual(['uni/os']);
		expect(open(['uni'], decks)).toEqual(['uni']);
	});

	it('keeps a card going while any of its decks is on', () => {
		expect(open(['dbms', 'viva'], { dbms: { active: false } })).toEqual(['viva']);
	});

	it('pauses only the temporary cards of a deck that leaves them out', () => {
		const decks = { dbms: { includeTemporary: false } };
		expect(open(['dbms'], decks)).toEqual(['dbms']);
		expect(open(['dbms'], decks, true)).toEqual([]);
		expect(open(['dbms/joins'], decks, true)).toEqual([]);
	});

	it('lets a temporary card in two decks come up through the one that includes them', () => {
		expect(open(['dbms', 'interview'], { dbms: { includeTemporary: false } }, true)).toEqual(['interview']);
	});

	it('can pause the cards that have no deck', () => {
		expect(open([NO_DECK], { [NO_DECK]: { active: false } })).toEqual([]);
		expect(open(['dbms'], { [NO_DECK]: { active: false } })).toEqual(['dbms']);
	});
});

describe('retentionFor', () => {
	const settings = (decks: Record<string, DeckSettings>) => ({ desiredRetention: 0.9, decks });

	it('comes from the nearest deck that sets it, or else the general setting', () => {
		const decks = { uni: { desiredRetention: 0.8 }, 'uni/dbms': { desiredRetention: 0.95 } };
		expect(retentionFor(card(['uni/dbms/joins']), settings(decks))).toBe(0.95);
		expect(retentionFor(card(['uni/os']), settings(decks))).toBe(0.8);
		expect(retentionFor(card(['hobby']), settings(decks))).toBe(0.9);
	});

	it('is the highest one for a card in several decks', () => {
		expect(retentionFor(card(['a', 'b']), settings({ a: { desiredRetention: 0.8 }, b: { desiredRetention: 0.85 } }))).toBe(0.85);
	});

	it('leaves out decks that are off, unless all of them are', () => {
		const decks = { a: { desiredRetention: 0.97, active: false }, b: { desiredRetention: 0.8 } };
		expect(retentionFor(card(['a', 'b']), settings(decks))).toBe(0.8);
		expect(retentionFor(card(['a']), settings(decks))).toBe(0.97);
	});
});

describe('isShuffled', () => {
	it('also holds for the sub-decks of a shuffled deck', () => {
		const decks = { uni: { shuffleNew: true } };
		expect(['uni', 'uni/dbms', 'hobby'].map((name) => isShuffled(deckRef(name), decks))).toEqual([true, true, false]);
	});
});

describe('changeDeck', () => {
	it('saves only what differs from the defaults', () => {
		const decks: Record<string, DeckSettings> = {};
		changeDeck(decks, 'dbms', { active: false, newPerDay: 0, includeTemporary: true });
		expect(decks).toEqual({ dbms: { active: false, newPerDay: 0 } });
		changeDeck(decks, 'dbms', { active: true });
		expect(decks).toEqual({ dbms: { newPerDay: 0 } });
		changeDeck(decks, 'dbms', { newPerDay: undefined });
		expect(Object.keys(decks)).toEqual([]);
	});

	it('works for a deck named like a built-in property', () => {
		const decks: Record<string, DeckSettings> = {};
		expect(deckSettings(decks, 'constructor')).toEqual({});
		changeDeck(decks, 'constructor', { active: false });
		expect(isDeckOn(deckRef('constructor'), decks)).toBe(false);
		expect(isDeckOn(deckRef('toString'), decks)).toBe(true);
	});
});
