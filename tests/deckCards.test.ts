import { describe, expect, it } from 'vitest';
import { CardIndex } from '../src/cards/cardIndex';
import { indexNote } from '../src/cards/noteCards';
import { cardsInDecks } from '../src/decks/deckCards';
import { DEFAULT_SETTINGS, SpacedRecallSettings } from '../src/settings';

function setup(text: string, decks: SpacedRecallSettings['decks']) {
	const settings = { ...DEFAULT_SETTINGS, decks };
	const index = new CardIndex();
	index.setNote('a.md', indexNote(text, { path: 'a.md', title: 'a', tags: [], frontmatter: null, editedAt: 0 }, settings));
	return { settings, cards: cardsInDecks(index, () => settings) };
}

describe('cardsInDecks', () => {
	it('gives the key of every card side that can be scheduled', () => {
		const { cards } = setup('a;;x ^one\nb;;;y ^two\nno id;;z', {});
		expect([...cards.keys()]).toEqual(['one', 'two', 'two:rev']);
	});

	it('pauses both sides of a card when its deck is off, and follows the settings', () => {
		const { cards, settings } = setup('a;;;x #review/dbms ^one\nb;;y #review/os ^two', { dbms: { active: false } });
		expect(['one', 'one:rev', 'two'].map((key) => cards.isPaused(key))).toEqual([true, true, false]);
		settings.decks = {};
		expect(cards.isPaused('one')).toBe(false);
	});

	it('takes the target retention from the deck', () => {
		const { cards } = setup('a;;x #review/dbms ^one\nb;;y ^two', { dbms: { desiredRetention: 0.8 } });
		expect(['one', 'two', 'deleted'].map((key) => cards.retention(key))).toEqual([0.8, 0.9, 0.9]);
	});

	it('does not call a card that is not in the vault paused', () => {
		expect(setup('', {}).cards.isPaused('deleted')).toBe(false);
	});
});
