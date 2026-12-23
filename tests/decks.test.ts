import { describe, expect, it } from 'vitest';
import { decksFromTags, folderOf, isInDeck, normalizeTag } from '../src/cards/decks';

describe('decks', () => {
	it('normalizes tags', () => {
		expect(normalizeTag('#Review/DBMS')).toBe('review/dbms');
	});

	it('maps tags under the prefix to deck paths', () => {
		expect(decksFromTags(['#review/dbms', 'review/os/threads', '#other', 'reviewer'], 'review')).toEqual(['dbms', 'os/threads']);
	});

	it('maps the bare prefix to the root deck', () => {
		expect(decksFromTags(['#review'], '#review')).toEqual(['']);
	});

	it('returns nothing for an empty prefix', () => {
		expect(decksFromTags(['#review/dbms'], '')).toEqual([]);
	});

	it('matches sub-decks', () => {
		expect(isInDeck('dbms/joins', 'dbms')).toBe(true);
		expect(isInDeck('dbms', 'dbms')).toBe(true);
		expect(isInDeck('dbmsx', 'dbms')).toBe(false);
		expect(isInDeck('os', '')).toBe(true);
	});

	it('finds a note folder', () => {
		expect(folderOf('a/b/c.md')).toBe('a/b');
		expect(folderOf('c.md')).toBe('');
	});
});
