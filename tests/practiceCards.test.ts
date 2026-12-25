import { describe, expect, it } from 'vitest';
import { CardIndex } from '../src/cards/cardIndex';
import { indexNote } from '../src/cards/noteCards';
import type { DeckSettingsMap } from '../src/decks/deckRules';
import { findPracticeCard, practiceCards } from '../src/practice/practiceCards';
import type { ReviewScope } from '../src/review/scope';
import { DEFAULT_SETTINGS } from '../src/settings';
import type { CardHistory } from '../src/storage/replay';

const DAY = 86_400_000;
const NOW = new Date(2026, 0, 12, 9).getTime();

interface Setup {
	decks?: DeckSettingsMap;
	histories?: Record<string, Partial<CardHistory>>;
	scope?: Partial<ReviewScope>;
	/** Notes last changed long ago. */
	old?: string[];
}

function vault(notes: Record<string, string>, old: string[] = []): CardIndex {
	const index = new CardIndex();
	for (const [path, text] of Object.entries(notes)) {
		const editedAt = old.includes(path) ? NOW - 9 * DAY : NOW;
		index.setNote(path, indexNote(text, { path, title: path, tags: [], frontmatter: null, editedAt }, DEFAULT_SETTINGS));
	}
	return index;
}

/** The keys that practice can ask, by note. */
function choice(notes: Record<string, string>, { decks = {}, histories = {}, scope = {}, old }: Setup = {}) {
	const history = (key: string) => histories[key] as CardHistory | undefined;
	const found = practiceCards({ index: vault(notes, old), history, decks }, { deck: null, filter: 'all', ...scope }, NOW);
	return { notes: found.notes.map(({ path, keys }) => [path, ...keys]), unanswered: found.unanswered };
}

describe('practiceCards', () => {
	it('lists the notes by folder and name, each with its cards in both directions', () => {
		const notes = { 'Unit 10/B.md': 'q;;a ^b1', 'Unit 2/Joins.md': 'q;;a ^j1\nr;;;s ^j2', 'Unit 2/Anomalies.md': 'q;;a ^a1', 'Zoo.md': 'q;;a ^z1', 'empty.md': 'no cards' };
		expect(choice(notes)).toEqual({
			notes: [
				['Zoo.md', 'z1'],
				['Unit 2/Anomalies.md', 'a1'],
				['Unit 2/Joins.md', 'j1', 'j2', 'j2:rev'],
				['Unit 10/B.md', 'b1'],
			],
			unanswered: 0,
		});
	});

	describe('with decks', () => {
		const notes = { 'a.md': 'q;;a #review/dbms ^one\nr;;s #review/dbms/joins #sec ^two\nt;;u #review/os ^three\nv;;w ^four\nx;;y #review/os #review/dbms ^five' };
		const decks = { dbms: { includeTemporary: false }, os: { active: false } };

		it('takes every card of a chosen deck and its sub-decks, also those that reviews pause', () => {
			expect(choice(notes, { decks, scope: { deck: 'dbms' } }).notes).toEqual([['a.md', 'one', 'two', 'five']]);
			expect(choice(notes, { decks, scope: { deck: 'dbms/joins' } }).notes).toEqual([['a.md', 'two']]);
			expect(choice(notes, { decks, scope: { deck: 'os' } }).notes).toEqual([['a.md', 'three', 'five']]);
			expect(choice(notes, { decks, scope: { deck: '' } }).notes).toEqual([['a.md', 'four']]);
		});

		it('takes no card for all decks whose decks are off, but keeps the temporary ones that a deck leaves out of reviews', () => {
			expect(choice(notes, { decks }).notes).toEqual([['a.md', 'one', 'two', 'four', 'five']]);
		});
	});

	it('leaves out suspended cards, and cards with no answer yet, which it counts', () => {
		const notes = { 'a.md': 'q;;a ^one\nr;;;s ^two\nt;; ^three\nu;;; ^four', 'b.md': 'v;; ^five' };
		const histories = { one: { suspended: true }, 'two:rev': { suspended: true } };
		expect(choice(notes, { histories })).toEqual({ notes: [['a.md', 'two']], unanswered: 3 });
	});

	it('leaves out cards with no ID of their own, as in reviews', () => {
		expect(choice({ 'a.md': 'q;;a ^one', 'copy.md': 'q;;a ^one', 'new.md': 'r;;s' }).notes).toEqual([['a.md', 'one']]);
	});

	it('narrows them down with the filters of a review', () => {
		const notes = { 'a.md': 'q;;a ^one\nr;;s #sec ^two', 'b.md': 't;;u ^three\nv;; ^four' };
		const failed: Partial<CardHistory> = { reviews: [{ t: NOW - 2 * DAY, rating: 1, device: 'dev' }] };
		const by = (filter: ReviewScope['filter']) => choice(notes, { histories: { three: failed }, scope: { filter }, old: ['a.md'] });
		expect(by('temporary')).toEqual({ notes: [['a.md', 'two']], unanswered: 0 });
		expect(by('edited')).toEqual({ notes: [['b.md', 'three']], unanswered: 1 });
		expect(by('failed')).toEqual({ notes: [['b.md', 'three']], unanswered: 0 });
	});
});

describe('findPracticeCard', () => {
	const index = vault({ 'a.md': 'q;;a ^one\nr;;;s ^two\nt;; ^three' });

	it('gives the card as it is now, and which way round to ask it', () => {
		expect(findPracticeCard(index, 'one')).toMatchObject({ key: 'one', side: 'forward', card: { front: 'q' } });
		expect(findPracticeCard(index, 'two:rev')).toMatchObject({ key: 'two:rev', side: 'reverse', card: { front: 'r' } });
	});

	it('gives nothing for a card that is gone or has lost its answer or its other direction', () => {
		expect(['gone', 'three', 'one:rev'].map((key) => findPracticeCard(index, key))).toEqual([null, null, null]);
	});
});
