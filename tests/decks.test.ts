import { describe, expect, it } from 'vitest';
import { deckRef, decksFromTags, decksOf, folderOf, isTagUnder, NO_DECK, normalizeTag } from '../src/cards/decks';
import { DEFAULT_SETTINGS } from '../src/settings';

describe('tags', () => {
	it('are compared without # and case', () => {
		expect(normalizeTag('#Review/DBMS')).toBe('review/dbms');
	});

	it('count as under a name when they are that tag or nested in it', () => {
		expect(['#card', 'Card/dbms', 'card/dbms/joins'].every((tag) => isTagUnder(tag, '#card'))).toBe(true);
		expect(['cards', 'dbms/card', 'car'].some((tag) => isTagUnder(tag, 'card'))).toBe(false);
	});

	it('are never under an empty name, so clearing a tag setting turns it off', () => {
		expect(isTagUnder('card', '')).toBe(false);
		expect(isTagUnder('', '')).toBe(false);
	});
});

describe('deck names', () => {
	it('come from tags under the prefix, as they are written', () => {
		expect(decksFromTags(['#review/DBMS', 'Review/os/threads', '#other', 'reviewer/x'], '#review')).toEqual(['DBMS', 'os/threads']);
	});

	it('are not given by the prefix on its own', () => {
		expect(decksFromTags(['#review', 'review/'], 'review')).toEqual([]);
		expect(decksFromTags(['#review/dbms'], '')).toEqual([]);
	});

	it('lead to keys for the deck and every deck above it, nearest first', () => {
		expect(deckRef('Uni/DBMS/Joins')).toEqual({ name: 'Uni/DBMS/Joins', keys: ['uni/dbms/joins', 'uni/dbms', 'uni'] });
		expect(deckRef(NO_DECK)).toEqual({ name: '', keys: [''] });
	});

	it('can be a folder', () => {
		expect(folderOf('a/b/c.md')).toBe('a/b');
		expect(folderOf('c.md')).toBe('');
	});
});

describe('decksOf', () => {
	const names = (format: 'basic' | 'heading' | 'note', tags: string[], over: Partial<typeof DEFAULT_SETTINGS> = {}, path = 'Uni/DBMS/a.md') =>
		decksOf({ format, tags, path }, { ...DEFAULT_SETTINGS, ...over }).map((d) => d.name);

	it('puts flashcards in decks by #review tags and whole notes by #card tags', () => {
		const tags = ['card/dbms', 'review/viva'];
		expect(names('note', tags)).toEqual(['dbms']);
		expect(names('basic', tags)).toEqual(['viva']);
	});

	it('uses the other kind of tag when a note has only that one', () => {
		expect(names('basic', ['card/dbms'])).toEqual(['dbms']);
		expect(names('note', ['card', 'review/dbms'])).toEqual(['dbms']);
	});

	it('goes by both kinds of tag for a heading card, as a card tag marks it but its note can have the other kind', () => {
		expect(names('heading', ['review/dbms', 'card/c'])).toEqual(['dbms', 'c']);
		expect(names('heading', ['review/dbms', 'card'])).toEqual(['dbms']);
		expect(names('heading', ['card/c'])).toEqual(['c']);
	});

	it('gives a card with no named deck the group for those', () => {
		expect(names('basic', [])).toEqual([NO_DECK]);
		expect(names('basic', ['review', 'hard'])).toEqual([NO_DECK]);
	});

	it('keeps every separate deck, but not one above another', () => {
		expect(names('basic', ['review/dbms', 'review/os', 'review/dbms/joins'])).toEqual(['os', 'dbms/joins']);
		expect(names('basic', ['review/DBMS', 'review/dbms'])).toEqual(['DBMS']);
	});

	it('uses folders instead of tags, or as well, when asked to', () => {
		expect(names('basic', ['review/os'], { deckSource: 'folders' })).toEqual(['Uni/DBMS']);
		expect(names('basic', ['review/os'], { deckSource: 'both' })).toEqual(['os', 'Uni/DBMS']);
		expect(names('basic', ['review/os'], { deckSource: 'folders' }, 'a.md')).toEqual([NO_DECK]);
		expect(names('basic', ['review/os'], { deckSource: 'both' }, 'a.md')).toEqual(['os']);
	});
});
