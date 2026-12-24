import { NO_DECK } from '../cards/decks';
import type { DeckRef, IndexedCard } from '../cards/types';
import type { SpacedRecallSettings } from '../settings';
import { deckSettings, includesTemporary } from './deckRules';

/** A deck in a list of decks. */
export interface DeckRow extends DeckRef {
	/** The deck's own key, which its settings are saved under. */
	key: string;
	/** How many decks are above it. */
	depth: number;
	/** Cards in the deck and its sub-decks. */
	cards: number;
	/** How many of them are temporary. */
	temporary: number;
}

/** What to call a deck on screen. */
export function deckLabel({ name }: Pick<DeckRef, 'name'>): string {
	return name === NO_DECK ? 'No deck' : name;
}

/** The same without the decks above it, for a list that shows those too. */
export function shortDeckLabel(deck: Pick<DeckRef, 'name'>): string {
	const label = deckLabel(deck);
	return label.slice(label.lastIndexOf('/') + 1);
}

/** Puts each sub-deck after the deck it is in, and the cards without a deck at the end. */
function compareRows(a: DeckRow, b: DeckRow): number {
	if (a.key === NO_DECK) return 1;
	if (b.key === NO_DECK) return -1;
	const [pathA, pathB] = [a.key.split('/'), b.key.split('/')];
	const i = pathA.findIndex((part, i) => part !== pathB[i]);
	const [partA, partB] = [pathA[i], pathB[i]];
	if (partA === undefined || partB === undefined) return pathA.length - pathB.length;
	return partA.localeCompare(partB, undefined, { numeric: true }) || (partA < partB ? -1 : 1);
}

/** Every deck the cards name, and the decks above those. */
export function listDecks(cards: Iterable<Pick<IndexedCard, 'decks' | 'temporary'>>): DeckRow[] {
	const rows = new Map<string, DeckRow>();
	for (const card of cards) {
		const counted = new Set<string>();
		for (const { name, keys } of card.decks) {
			const path = name.split('/');
			keys.forEach((key, i) => {
				if (counted.has(key)) return;
				counted.add(key);
				const depth = path.length - i - 1;
				const row = rows.get(key) ?? { name: path.slice(0, depth + 1).join('/'), key, keys: keys.slice(i), depth, cards: 0, temporary: 0 };
				row.cards++;
				if (card.temporary) row.temporary++;
				rows.set(key, row);
			});
		}
	}
	return [...rows.values()].sort(compareRows);
}

/** One line about a deck: how many cards it has, and which of its settings are not the usual ones. */
export function deckSummary(row: DeckRow, { decks, temporaryTag }: Pick<SpacedRecallSettings, 'decks' | 'temporaryTag'>): string {
	const { desiredRetention, newPerDay, reviewsPerDay, shuffleNew } = deckSettings(decks, row.key);
	const parts = [`${row.cards} card${row.cards === 1 ? '' : 's'}`];
	if (row.temporary > 0) parts.push(`${row.temporary} with #${temporaryTag}${includesTemporary(row, decks) ? '' : ' paused'}`);
	if (desiredRetention !== undefined) parts.push(`${Math.round(desiredRetention * 100)}% retention`);
	if (newPerDay !== undefined) parts.push(`${newPerDay} new a day`);
	if (reviewsPerDay !== undefined) parts.push(`${reviewsPerDay} reviews a day`);
	if (shuffleNew) parts.push('new cards shuffled');
	return parts.join(', ');
}
