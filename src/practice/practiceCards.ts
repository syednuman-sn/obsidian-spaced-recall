import { cardSides, parseSideKey } from '../cards/blockIds';
import type { CardIndex } from '../cards/cardIndex';
import { folderOf } from '../cards/decks';
import type { CardSide, IndexedCard } from '../cards/types';
import { DeckSettingsMap, isDeckOn } from '../decks/deckRules';
import { passesFilter, ReviewScope } from '../review/scope';
import type { CardHistory } from '../storage/replay';

/**
 * Practice is separate from reviews. It reads the review history to choose
 * cards, but nothing in this folder can write to it.
 */

/** One side of a card, to ask in practice. */
export interface PracticeCard {
	key: string;
	side: CardSide;
	card: IndexedCard;
}

/** A note with cards to practice. */
export interface PracticeNote {
	path: string;
	/** The keys of its card sides, in the order they are in the note. */
	keys: string[];
}

export interface PracticeSource {
	index: CardIndex;
	/** What the review logs say about a card side. */
	history: (key: string) => CardHistory | undefined;
	decks: DeckSettingsMap;
}

export interface PracticeChoice {
	notes: PracticeNote[];
	/** How many more cards there are that have no answer yet. */
	unanswered: number;
}

/**
 * The cards to choose from for `scope`. A chosen deck gives all its cards, also
 * those that reviews pause. All decks together leave out the decks that are
 * off, but not the temporary cards of the others.
 */
export function practiceCards({ index, history, decks }: PracticeSource, { deck, filter }: ReviewScope, now: number): PracticeChoice {
	const notes = new Map<string, string[]>();
	let unanswered = 0;
	for (const { key, card } of index.sides()) {
		const isInScope = card.decks.some((ref) => (deck === null ? isDeckOn(ref, decks) : ref.keys.includes(deck)));
		const past = history(key);
		if (!isInScope || past?.suspended || !passesFilter(filter, card, past?.reviews ?? [], now)) continue;
		if (card.emptyAnswer) {
			unanswered++;
			continue;
		}
		const keys = notes.get(card.path) ?? [];
		keys.push(key);
		notes.set(card.path, keys);
	}
	return { notes: [...notes].map(([path, keys]) => ({ path, keys })).sort(byFolderAndName), unanswered };
}

function byFolderAndName(a: PracticeNote, b: PracticeNote): number {
	const compare = (x: string, y: string) => x.localeCompare(y, undefined, { numeric: true });
	return compare(folderOf(a.path), folderOf(b.path)) || compare(a.path, b.path);
}

/** The card with this key as it is in its note now, or null if it can no longer be asked. */
export function findPracticeCard(index: CardIndex, key: string): PracticeCard | null {
	const { blockId, side } = parseSideKey(key);
	const card = index.get(blockId);
	if (!card || card.emptyAnswer || !cardSides(card).some((ref) => ref.key === key)) return null;
	return { key, side, card };
}
