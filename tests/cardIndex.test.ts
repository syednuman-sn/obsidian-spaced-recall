import { describe, expect, it } from 'vitest';
import { CardIndex } from '../src/cards/cardIndex';
import { indexNote, NoteInfo } from '../src/cards/noteCards';
import { DEFAULT_SETTINGS } from '../src/settings';

function note(path: string, text: string, tags: string[] = [], frontmatter: Record<string, unknown> | null = null) {
	const info: NoteInfo = { path, title: path.replace(/\.md$/, ''), tags, frontmatter };
	return indexNote(text, info, DEFAULT_SETTINGS);
}

describe('indexNote', () => {
	it('adds note tags to every card, normalized', () => {
		const [card] = note('a.md', 'q #Extra;;a', ['#review/DBMS']);
		expect(card?.allTags.sort()).toEqual(['extra', 'review/dbms']);
		expect(card?.path).toBe('a.md');
	});

	it('makes a whole-note card when the note has the card tag', () => {
		const cards = note('Joins.md', '---\nsr-id: abc123\n---\nInner, outer.\n\nq;;a', ['#card', '#review/dbms'], { 'sr-id': 'abc123' });
		expect(cards.map((c) => c.format)).toEqual(['note', 'basic']);
		expect(cards[0]).toMatchObject({ front: 'Joins', blockId: 'abc123' });
		expect(cards[0]?.allTags).toContain('review/dbms');
	});

	it('ignores an invalid note ID', () => {
		expect(note('n.md', 'body', ['card'], { 'sr-id': 'bad id!' })[0]?.blockId).toBeNull();
	});
});

describe('CardIndex', () => {
	it('stores and looks up cards by block ID', () => {
		const index = new CardIndex();
		index.setNote('a.md', note('a.md', 'q;;a ^id1aaa\nq2;; ^id2aaa'));
		expect(index.get('id1aaa')?.front).toBe('q');
		expect(index.stats()).toEqual({ notes: 1, cards: 2, twoWay: 0, emptyAnswers: 1, missingIds: 0, duplicateIds: 0 });
	});

	it('updates a note incrementally', () => {
		const index = new CardIndex();
		index.setNote('a.md', note('a.md', 'q;;a ^id1aaa'));
		index.setNote('a.md', note('a.md', 'q;;changed ^id1aaa\nnew;;card'));
		expect(index.get('id1aaa')?.back).toBe('changed');
		expect(index.stats().missingIds).toBe(1);
	});

	it('removes a deleted note', () => {
		const index = new CardIndex();
		index.setNote('a.md', note('a.md', 'q;;a ^id1aaa'));
		index.removeNote('a.md');
		expect(index.get('id1aaa')).toBeUndefined();
		expect(index.stats().cards).toBe(0);
	});

	it('follows a rename and keeps ownership', () => {
		const index = new CardIndex();
		index.setNote('a.md', note('a.md', 'q;;a ^id1aaa'));
		index.setNote('copy.md', note('copy.md', 'q;;a ^id1aaa'));
		index.renameNote('a.md', 'b.md');
		expect(index.get('id1aaa')?.path).toBe('b.md');
		expect(index.isTakenElsewhere('id1aaa', 'copy.md')).toBe(true);
		expect(index.isTakenElsewhere('id1aaa', 'b.md')).toBe(false);
	});

	it('lets the first note keep an ID and flags the copy', () => {
		const index = new CardIndex();
		index.setNote('orig.md', note('orig.md', 'q;;a ^id1aaa'));
		index.setNote('copy.md', note('copy.md', 'q;;a ^id1aaa'));
		expect(index.get('id1aaa')?.path).toBe('orig.md');
		const [copy] = index.cardsIn('copy.md');
		expect(copy && index.needsId(copy)).toBe(true);
		expect(index.stats().duplicateIds).toBe(1);
	});

	it('keeps ownership when the owning note is re-indexed', () => {
		const index = new CardIndex();
		index.setNote('orig.md', note('orig.md', 'q;;a ^id1aaa'));
		index.setNote('copy.md', note('copy.md', 'q;;a ^id1aaa'));
		index.setNote('orig.md', note('orig.md', 'q;;edited ^id1aaa'));
		expect(index.get('id1aaa')?.path).toBe('orig.md');
	});

	it('hands an ID to the copy when the original goes away', () => {
		const index = new CardIndex();
		index.setNote('orig.md', note('orig.md', 'q;;a ^id1aaa'));
		index.setNote('copy.md', note('copy.md', 'q;;a ^id1aaa'));
		index.removeNote('orig.md');
		expect(index.get('id1aaa')?.path).toBe('copy.md');
		expect(index.stats().duplicateIds).toBe(0);
	});

	it('flags a second card with the same ID in one note', () => {
		const index = new CardIndex();
		index.setNote('a.md', note('a.md', 'q;;a ^id1aaa\nq2;;b ^id1aaa'));
		const [first, second] = index.cardsIn('a.md');
		expect(first && index.needsId(first)).toBe(false);
		expect(second && index.needsId(second)).toBe(true);
	});
});
