import { describe, expect, it } from 'vitest';
import { parseCards, parseNoteCard, splitLines } from '../src/cards/parser';
import { editTarget } from '../src/review/editTarget';

const options = { questionCalloutTypes: ['question'], answerCalloutTypes: ['answer'], cardTag: 'card', ownTags: ['card', 'sec'] };

/** Opens the only card for editing, types `typed` at the cursor, and returns the note. */
function typeInto(text: string, typed: string, card = parseCards(text, options)[0]): string {
	if (!card) throw new Error('no card');
	const target = editTarget(text, card, 'answer');
	const splice = (source: string, from: { line: number; ch: number }, to: { line: number; ch: number }, insert: string) => {
		const lines = splitLines(source);
		const offset = (p: { line: number; ch: number }) => lines.slice(0, p.line).reduce((n, l) => n + l.length + 1, 0) + p.ch;
		return source.slice(0, offset(from)) + insert + source.slice(offset(to));
	};
	const edited = target.edit ? splice(text, target.edit.from, target.edit.to, target.edit.text) : text;
	return splice(edited, target.cursor, target.cursor, typed);
}

describe('editTarget', () => {
	it('goes to the first line of a card that has an answer, changing nothing', () => {
		const text = 'x\n\nq;;a ^abc';
		expect(editTarget(text, parseCards(text, options)[0]!, 'answer')).toEqual({ cursor: { line: 2, ch: 0 }, edit: null });
	});

	it.each([
		['inline', 'Explain 3NF;;', 'Explain 3NF;;typed'],
		['inline with an ID', '- Explain 3NF;; ^abc\nnext', '- Explain 3NF;;typed ^abc\nnext'],
		['reversed', 'Paris;;; ^abc', 'Paris;;;typed ^abc'],
		['an empty answer callout', '> [!question] Q\n\n> [!answer]-\n>\n\n^abc', '> [!question] Q\n\n> [!answer]-\n> typed\n\n^abc'],
		['a title-only answer callout', '> [!question] Q\n\n> [!answer]- ^abc', '> [!question] Q\n\n> [!answer]-\n> typed ^abc'],
		['an answer callout with a space', '> [!question] Q\n\n> [!answer]-\n> ', '> [!question] Q\n\n> [!answer]-\n> typed'],
		['an answer callout holding only an ID', '> [!question] Q\n\n> [!answer]-\n> ^abc', '> [!question] Q\n\n> [!answer]-\n> typed ^abc'],
		['a question with no answer callout', '> [!question] Q', '> [!question] Q\n\n> [!answer]-\n> typed'],
		['a question with an ID line', '> [!question] Q\n\n^abc\n\ntext', '> [!question] Q\n\n> [!answer]-\n> typed\n\n^abc\n\ntext'],
		['a question with text right after', '> [!question] Q\n> more\ntext', '> [!question] Q\n> more\n\n> [!answer]-\n> typed\n\ntext'],
		['a question with the ID on it', '> [!question] Q ^abc\n\ntext', '> [!question] Q\n\n> [!answer]-\n> typed\n\n^abc\n\ntext'],
		['a tagged line', 'Explain 3NF;; #sec ^abc', 'Explain 3NF;;typed #sec ^abc'],
		['a tag right after the separator', 'Explain 3NF;;#sec ^abc', 'Explain 3NF;;typed #sec ^abc'],
		['a line with a tag after the ID', 'Explain 3NF;; ^abc #sec', 'Explain 3NF;;typed ^abc #sec'],
		['a tagged title-only answer callout', '> [!question] Q\n\n> [!answer]- #sec', '> [!question] Q\n\n> [!answer]-\n> typed #sec'],
		['an answer callout holding only a tag', '> [!question] Q\n\n> [!answer]-\n> #sec', '> [!question] Q\n\n> [!answer]-\n> typed #sec'],
		['a tagged question with the ID on it', '> [!question] Q #sec ^abc', '> [!question] Q #sec\n\n> [!answer]-\n> typed\n\n^abc'],
		['a question with a tag after the ID', '> [!question] Q ^abc #sec', '> [!question] Q #sec\n\n> [!answer]-\n> typed\n\n^abc'],
		['a heading with its ID below', '### Q #card\n^card-abc123', '### Q #card\n^card-abc123\n\ntyped'],
		['a heading and the next one', '### Q #card\n^card-abc123\n\n### Next\ntext', '### Q #card\n^card-abc123\n\ntyped\n\n### Next\ntext'],
		['a heading right above the next one', '### Q #card ^mine\n### Next', '### Q #card ^mine\ntyped\n\n### Next'],
		['a heading with room below it', '### Q #card\n\n^card-abc123\n\n\n\n### Next', '### Q #card\n\n^card-abc123\n\ntyped\n\n### Next'],
		['a heading above a dividing line', '### Q #card\n^card-abc123\n\n---\n', '### Q #card\n^card-abc123\n\ntyped\n\n---\n'],
		['a heading at the end of a note', '### Q #card\n^card-abc123\n', '### Q #card\n^card-abc123\n\ntyped'],
		['a heading with no ID', '### Q #card\n', '### Q #card\ntyped'],
	])('puts the cursor where the answer goes: %s', (_name, before, after) => {
		const result = typeInto(before, 'typed');
		expect(result).toBe(after);
		const [old] = parseCards(before, options);
		const [now, ...rest] = parseCards(result, options);
		expect(rest).toEqual([]);
		expect(now).toMatchObject({ front: old?.front, back: 'typed', blockId: old?.blockId, tags: old?.tags });
	});

	it('goes below the front matter of an empty whole-note card', () => {
		const text = '---\nsr-id: abc\n---';
		expect(typeInto(text, 'typed', parseNoteCard(text, 'T', 'abc', []))).toBe('---\nsr-id: abc\n---\ntyped');
	});

	it.each([
		['#card/dbms #sec', '#card/dbms #sec\n\ntyped'],
		['---\nsr-id: abc\n---\n#card/dbms\n\n', '---\nsr-id: abc\n---\n#card/dbms\n\ntyped'],
	])('goes below the tags of a whole-note card with nothing else in it: %j', (before, after) => {
		expect(typeInto(before, 'typed', parseNoteCard(before, 'T', 'abc', options.ownTags))).toBe(after);
	});
});
