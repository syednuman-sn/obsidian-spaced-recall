import type { SpacedRecallSettings } from '../settings';
import type { CardFormat, DeckRef } from './types';

/**
 * Decks are names that a card gets from its tags or its folder. They own no
 * files and no review state, so moving or re-tagging a card never touches its
 * history. What a deck's settings mean for its cards is in `decks/deckRules.ts`.
 */

/** Name and key of the group for cards that name no deck. */
export const NO_DECK = '';

/** Strips `#` and lowercases, so `#Review/DBMS` and `review/dbms` compare equal. */
export function normalizeTag(tag: string): string {
	return tag.replace(/^#/, '').trim().toLowerCase();
}

/** True when `tag` is `name` or nested in it, which is how Obsidian matches tags: `card/dbms` is under `card`. */
export function isTagUnder(tag: string, name: string): boolean {
	const root = normalizeTag(name).replace(/\/+$/, '');
	const candidate = normalizeTag(tag);
	return root !== '' && (candidate === root || candidate.startsWith(`${root}/`));
}

function pathParts(path: string): string[] {
	return path.split('/').filter((part) => part !== '');
}

/** The decks that tags under `prefix` name, as written: with prefix `review`, `#review/dbms/joins` names `dbms/joins`. */
export function decksFromTags(tags: string[], prefix: string): string[] {
	const prefixLength = pathParts(prefix).length;
	return tags
		.filter((tag) => isTagUnder(tag, prefix))
		.map((tag) => pathParts(tag).slice(prefixLength).join('/'))
		.filter((name) => name !== NO_DECK);
}

/** The folder a note lives in, as a deck-style path (`""` for the vault root). */
export function folderOf(path: string): string {
	const slash = path.lastIndexOf('/');
	return slash < 0 ? '' : path.slice(0, slash);
}

export function deckRef(name: string): DeckRef {
	const path = name.toLowerCase().split('/');
	return { name, keys: path.map((_, i) => path.slice(0, path.length - i).join('/')) };
}

/** Leaves out repeats, and decks that are above another one in the list: a card in `dbms/joins` is in `dbms` anyway. */
function mostSpecific(decks: DeckRef[]): DeckRef[] {
	return decks.filter((deck, i) => {
		const key = deck.keys[0] ?? NO_DECK;
		return !decks.some((other, j) => other.keys.includes(key, 1) || (other.keys[0] === key && j < i));
	});
}

/**
 * The decks a card is in, always at least one. Flashcards go by `#review/…`
 * tags and whole notes by `#card/…` tags, but a note with only one of the two
 * kinds uses it for all its cards. A heading card goes by both kinds: a card
 * tag makes it one, and its note can have the other kind.
 */
export function decksOf(
	card: { format: CardFormat; path: string; tags: string[] },
	settings: Pick<SpacedRecallSettings, 'deckSource' | 'deckTagPrefix' | 'noteCardTag'>,
): DeckRef[] {
	const names: string[] = [];
	if (settings.deckSource !== 'folders') {
		const byReviewTag = decksFromTags(card.tags, settings.deckTagPrefix);
		const byCardTag = decksFromTags(card.tags, settings.noteCardTag);
		const [own, other] = card.format === 'note' ? [byCardTag, byReviewTag] : [byReviewTag, byCardTag];
		if (card.format === 'heading') names.push(...own, ...other);
		else names.push(...(own.length > 0 ? own : other));
	}
	if (settings.deckSource !== 'tags') names.push(folderOf(card.path));

	const decks = mostSpecific(names.filter((name) => name !== NO_DECK).map(deckRef));
	return decks.length > 0 ? decks : [deckRef(NO_DECK)];
}
