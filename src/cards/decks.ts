/**
 * Decks are filters computed from a card's tags and folder; they own no files
 * and no state. This module holds the matching rules so later phases (deck
 * on/off, per-deck settings) share one definition.
 */

/** Strips `#` and lowercases, so `#Review/DBMS` and `review/dbms` compare equal. */
export function normalizeTag(tag: string): string {
	return tag.replace(/^#/, '').trim().toLowerCase();
}

/**
 * Deck paths named by tags under `prefix`. With prefix `review`, the tag
 * `#review/dbms/joins` gives the deck `dbms/joins`, and a bare `#review`
 * gives the root deck `""`.
 */
export function decksFromTags(tags: string[], prefix: string): string[] {
	const root = normalizeTag(prefix).replace(/\/+$/, '');
	if (root === '') return [];
	const decks = new Set<string>();
	for (const raw of tags) {
		const tag = normalizeTag(raw);
		if (tag === root) decks.add('');
		else if (tag.startsWith(`${root}/`)) decks.add(tag.slice(root.length + 1));
	}
	return [...decks].sort();
}

/** True when a deck path is `deck` or one of its sub-decks. */
export function isInDeck(cardDeck: string, deck: string): boolean {
	if (deck === '') return true;
	return cardDeck === deck || cardDeck.startsWith(`${deck}/`);
}

/** The folder a note lives in, as a deck-style path (`""` for the vault root). */
export function folderOf(path: string): string {
	const slash = path.lastIndexOf('/');
	return slash < 0 ? '' : path.slice(0, slash);
}
