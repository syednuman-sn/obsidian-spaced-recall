import type { DeckRef, IndexedCard } from '../cards/types';
import type { SpacedRecallSettings } from '../settings';

/** What the user set for one deck. Anything left out has its default. */
export interface DeckSettings {
	/** False pauses the deck and its sub-decks. */
	active?: boolean;
	/** False pauses only the temporary cards in the deck and its sub-decks. */
	includeTemporary?: boolean;
	/** The deck's own target retention. Without it, the deck above decides, and then the general setting. */
	desiredRetention?: number;
	/** The most new cards to start in a day, sub-decks included. No limit by default. */
	newPerDay?: number;
	/** The most reviews in a day, sub-decks included. No limit by default. */
	reviewsPerDay?: number;
	/** Bring up the new cards of the deck and its sub-decks in random order. */
	shuffleNew?: boolean;
}

/** Deck settings by deck key. Decks nobody changed are not in here. */
export type DeckSettingsMap = Record<string, DeckSettings>;

const DEFAULTS: DeckSettings = { active: true, includeTemporary: true, shuffleNew: false };

/** The settings saved for one deck. Checked by `hasOwnProperty`, so that a deck can be called `constructor`. */
export function deckSettings(decks: DeckSettingsMap, key: string): DeckSettings {
	return (Object.prototype.hasOwnProperty.call(decks, key) ? decks[key] : undefined) ?? {};
}

/** Changes some of a deck's settings, keeping only what differs from the defaults. */
export function changeDeck(decks: DeckSettingsMap, key: string, change: DeckSettings): void {
	const all = Object.entries({ ...deckSettings(decks, key), ...change });
	const own = all.filter(([name, value]) => value !== undefined && value !== DEFAULTS[name as keyof DeckSettings]);
	if (own.length > 0) decks[key] = Object.fromEntries(own);
	else delete decks[key];
}

/** A deck is on unless it was turned off, or a deck above it was. */
export function isDeckOn(deck: DeckRef, decks: DeckSettingsMap): boolean {
	return deck.keys.every((key) => deckSettings(decks, key).active !== false);
}

export function includesTemporary(deck: DeckRef, decks: DeckSettingsMap): boolean {
	return deck.keys.every((key) => deckSettings(decks, key).includeTemporary !== false);
}

export function isShuffled(deck: DeckRef, decks: DeckSettingsMap): boolean {
	return deck.keys.some((key) => deckSettings(decks, key).shuffleNew === true);
}

/**
 * The decks a card can come up through. One is enough, so a temporary card in
 * two decks comes up while either of them is on and includes temporary cards.
 * A card with none is paused.
 */
export function openDecks(card: Pick<IndexedCard, 'decks' | 'temporary'>, decks: DeckSettingsMap): DeckRef[] {
	return card.decks.filter((deck) => isDeckOn(deck, decks) && (!card.temporary || includesTemporary(deck, decks)));
}

/** A deck's target retention: its own, or the one from the nearest deck above it, or the general setting. */
export function deckRetention(deck: DeckRef, settings: Pick<SpacedRecallSettings, 'decks' | 'desiredRetention'>): number {
	for (const key of deck.keys) {
		const { desiredRetention } = deckSettings(settings.decks, key);
		if (desiredRetention !== undefined) return desiredRetention;
	}
	return settings.desiredRetention;
}

/** The target retention for a card. In several decks, the one that asks for the most wins. */
export function retentionFor(card: Pick<IndexedCard, 'decks' | 'temporary'>, settings: Pick<SpacedRecallSettings, 'decks' | 'desiredRetention'>): number {
	const open = openDecks(card, settings.decks);
	return Math.max(...(open.length > 0 ? open : card.decks).map((deck) => deckRetention(deck, settings)));
}
