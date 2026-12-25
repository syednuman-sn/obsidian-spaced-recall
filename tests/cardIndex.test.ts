import { describe, expect, it } from 'vitest';
import { CardIndex } from '../src/cards/cardIndex';
import { indexNote, NoteInfo } from '../src/cards/noteCards';
import { DEFAULT_SETTINGS } from '../src/settings';

/** Indexes a note. Tags in `text` are found the way Obsidian does; `frontTags` are the ones in its properties. */
function note(path: string, text: string, frontTags: string[] = [], frontmatter: Record<string, unknown> | null = null) {
	const inText = text.split('\n').flatMap((body, line) => [...body.matchAll(/(?:^|\s)(#[A-Za-z][\w/-]*)/g)].map((m) => ({ tag: m[1] ?? '', line })));
	const tags = [...frontTags.map((tag) => ({ tag, line: null })), ...inText];
	const info: NoteInfo = { path, title: path.replace(/\.md$/, ''), tags, frontmatter, editedAt: 5 };
	return indexNote(text, info, DEFAULT_SETTINGS);
}

describe('indexNote', () => {
	const deckNames = (cards: ReturnType<typeof note>) => cards.map((c) => c.decks.map((d) => d.name));

	it('ties each card to its note', () => {
		expect(note('a.md', 'q;;a')[0]).toMatchObject({ front: 'q', path: 'a.md', editedAt: 5 });
	});

	it('puts every card in the decks of its note, and a tagged card in its own as well', () => {
		const cards = note('a.md', '#review/dbms\n\nq;;a\nr;;b #review/os', ['review/viva']);
		expect(deckNames(cards)).toEqual([['viva', 'dbms'], ['viva', 'dbms', 'os']]);
	});

	it('takes #sec on a card for that card, and anywhere else for the whole note', () => {
		const temporary = (cards: ReturnType<typeof note>) => cards.map((c) => c.temporary);
		expect(temporary(note('a.md', 'q;;a\nr;;b #sec\n> [!question] Q #sec\n\n> [!answer]-\n> A'))).toEqual([false, true, true]);
		expect(temporary(note('a.md', '#sec\n\nq;;a\nr;;b'))).toEqual([true, true]);
		expect(temporary(note('a.md', 'q;;a\nr;;b', ['sec']))).toEqual([true, true]);
		expect(temporary(note('a.md', 'q;;a #section'))).toEqual([false]);
	});

	it('makes a whole-note card when the note has the card tag', () => {
		const cards = note('Joins.md', '---\nsr-id: abc123\n---\nInner, outer.\n\nq;;a', ['#card/dbms', '#review/viva'], { 'sr-id': 'abc123' });
		expect(cards.map((c) => c.format)).toEqual(['note', 'basic']);
		expect(cards[0]).toMatchObject({ front: 'Joins', blockId: 'abc123' });
		expect(deckNames(cards)).toEqual([['dbms'], ['viva']]);
	});

	it('does not make the note a card because one of its cards has the card tag', () => {
		expect(note('a.md', 'q;;a #card').map((c) => c.format)).toEqual(['basic']);
	});

	describe('with heading cards', () => {
		const formats = (cards: ReturnType<typeof note>) => cards.map((c) => c.format);
		const temporary = (cards: ReturnType<typeof note>) => cards.map((c) => c.temporary);

		it('takes the card tag on a heading for its section only', () => {
			const cards = note('a.md', '### Q #card/c\ntext\n\n### Plain\n\nq;;a');
			expect(formats(cards)).toEqual(['heading', 'basic']);
			expect(deckNames(cards)).toEqual([['c'], ['']]);
		});

		it.each(['### #card/c\ntext', '> ### Q #card/c\n> text', '- ### Q #card/c', '1. Text\n   > ### Q #card/c'])(
			'never makes the note a card because of the tag on a heading that cannot be one: %j',
			(text) => expect(note('a.md', text)).toEqual([]),
		);

		it('still makes a whole-note card when the tag is anywhere else, also in the section of a heading card', () => {
			expect(formats(note('a.md', '### Q #card/c\ntext', ['card/c']))).toEqual(['note', 'heading']);
			expect(formats(note('a.md', '### Q #card/c\ntext\n\n#card/c'))).toEqual(['note', 'heading']);
		});

		it('puts a heading card in the decks of its note as well', () => {
			expect(deckNames(note('a.md', '#review/dbms\n\n### Q #card/c\ntext\n\nq;;a'))).toEqual([['dbms', 'c'], ['dbms']]);
			expect(deckNames(note('a.md', '## Joins #review/dbms\n### Q #card\ntext\n\nq;;a'))).toEqual([['dbms'], ['dbms']]);
		});

		it('takes #sec on the heading or beside its ID for that card, and in the text below for the whole note', () => {
			expect(temporary(note('a.md', '### Q #card/c #sec\ntext\n\nq;;a'))).toEqual([true, false]);
			expect(temporary(note('a.md', '### Q #card/c\n^card-abc123 #sec\n\ntext\n\nq;;a'))).toEqual([true, false]);
			expect(temporary(note('a.md', '### Q #card/c\ntext\n\nq;;a #sec'))).toEqual([false, true]);
			expect(temporary(note('a.md', '### Q #card/c\ntext #sec\n\nq;;a'))).toEqual([true, true]);
		});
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

	it('lists every side that can be reviewed with its card, leaving out copies and cards with no ID', () => {
		const index = new CardIndex();
		index.setNote('orig.md', note('orig.md', 'q;;a ^id1aaa\nr;;;s ^id2aaa\nno;;id'));
		index.setNote('copy.md', note('copy.md', 'q;;a ^id1aaa'));
		expect([...index.sides()].map(({ key, card }) => [key, card.path, card.front])).toEqual([
			['id1aaa', 'orig.md', 'q'],
			['id2aaa', 'orig.md', 'r'],
			['id2aaa:rev', 'orig.md', 'r'],
		]);
	});

	it('looks up the newest version of a card after its note changed or moved', () => {
		const index = new CardIndex();
		index.setNote('a.md', note('a.md', 'x;;y ^id1aaa\nq;;a ^id1aaa'));
		index.setNote('a.md', note('a.md', 'q;;edited ^id1aaa'));
		index.renameNote('a.md', 'b.md');
		expect(index.get('id1aaa')).toBe(index.cardsIn('b.md')[0]);
		expect(index.get('id1aaa')).toMatchObject({ path: 'b.md', back: 'edited' });
	});

	it('flags a second card with the same ID in one note', () => {
		const index = new CardIndex();
		index.setNote('a.md', note('a.md', 'q;;a ^id1aaa\nq2;;b ^id1aaa'));
		const [first, second] = index.cardsIn('a.md');
		expect(first && index.needsId(first)).toBe(false);
		expect(second && index.needsId(second)).toBe(true);
	});
});
