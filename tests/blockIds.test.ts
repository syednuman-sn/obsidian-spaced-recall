import { describe, expect, it } from 'vitest';
import { assignBlockIds, cardSides, parseSideKey, randomBlockId, sideKey, uniqueBlockId } from '../src/cards/blockIds';
import { parseCards } from '../src/cards/parser';

const opts = { questionCalloutTypes: ['question'], answerCalloutTypes: ['answer'], cardTag: 'card', ownTags: ['review', 'card', 'sec'] };

function assign(text: string, taken: string[] = []) {
	// Drive the real random generator with a fixed stream so IDs are predictable.
	let n = 1;
	const random = () => (n = (n * 16807) % 2147483647) / 2147483647;
	return assignBlockIds(text, opts, { isTakenElsewhere: (id) => taken.includes(id), random });
}

describe('random IDs', () => {
	it('are six lowercase letters or digits', () => {
		for (let i = 0; i < 50; i++) expect(randomBlockId()).toMatch(/^[a-z0-9]{6}$/);
	});

	it('uniqueBlockId skips taken IDs', () => {
		const values = [0, 0, 0, 0, 0, 0, 1 / 36, 0, 0, 0, 0, 0];
		let i = 0;
		const id = uniqueBlockId((x) => x === 'aaaaaa', () => values[i++] ?? 0);
		expect(id).toBe('baaaaa');
	});
});

describe('card sides', () => {
	it('gives a basic card one side keyed by its block ID', () => {
		expect(cardSides({ format: 'basic', blockId: 'abc' })).toEqual([{ key: 'abc', blockId: 'abc', side: 'forward' }]);
	});

	it('gives a reversed card a second side with a suffix', () => {
		expect(cardSides({ format: 'reversed', blockId: 'abc' }).map((s) => s.key)).toEqual(['abc', 'abc:rev']);
		expect(sideKey('abc', 'reverse')).toBe('abc:rev');
	});

	it('gives a card without an ID no sides', () => {
		expect(cardSides({ format: 'basic', blockId: null })).toEqual([]);
		expect(cardSides({ format: 'reversed', blockId: 'abc', emptyAnswer: true }).map((s) => s.key)).toEqual(['abc']);
		expect(cardSides({ format: 'reversed', blockId: 'abc' }).map((s) => parseSideKey(s.key))).toEqual(cardSides({ format: 'reversed', blockId: 'abc' }));
	});
});

describe('assignBlockIds', () => {
	it('appends an ID to inline cards that lack one', () => {
		const result = assign('a;;b\nc;;;d  \n');
		const lines = result.text.split('\n');
		expect(lines[0]).toMatch(/^a;;b \^[a-z0-9]{6}$/);
		expect(lines[1]).toMatch(/^c;;;d \^[a-z0-9]{6}$/);
		expect(result.assigned).toHaveLength(2);
		const reparsed = parseCards(result.text, opts);
		expect(reparsed.map((c) => c.blockId)).toEqual(result.assigned.map((a) => a.id));
		expect(reparsed.map((c) => c.back)).toEqual(['b', 'd']);
	});

	it('gives an empty-answer card an ID it can be parsed back from', () => {
		const result = assign('q;;');
		const [card] = parseCards(result.text, opts);
		expect(card).toMatchObject({ emptyAnswer: true, blockId: result.assigned[0]?.id });
	});

	it('leaves text alone when every card has a unique ID', () => {
		const text = 'a;;b ^aaa111\nc;;d ^bbb222';
		expect(assign(text)).toEqual({ text, assigned: [] });
	});

	it('puts a callout ID on its own line with blank lines around it', () => {
		const text = '> [!question] Q\n\n> [!answer]-\n> A\nnext;;card';
		const result = assign(text);
		const lines = result.text.split('\n');
		expect(lines.slice(3, 7)).toEqual(['> A', '', `^${result.assigned[0]?.id}`, '']);
		expect(lines[7]).toMatch(/^next;;card \^/);
		const reparsed = parseCards(result.text, opts);
		expect(reparsed).toHaveLength(2);
		expect(reparsed[0]).toMatchObject({ format: 'callout', back: 'A', blockId: result.assigned[0]?.id });
	});

	it('adds no extra blank line at the end of the note', () => {
		const result = assign('> [!question] Q\n\n> [!answer]-\n> A');
		expect(result.text).toBe(`> [!question] Q\n\n> [!answer]-\n> A\n\n^${result.assigned[0]?.id}`);
	});

	it('gives a copied ID in the same note a fresh one', () => {
		const result = assign('a;;b ^dup111\nc;;d ^dup111');
		expect(result.assigned).toEqual([{ line: 1, id: expect.stringMatching(/^[a-z0-9]{6}$/) as unknown, replaced: 'dup111' }]);
		const lines = result.text.split('\n');
		expect(lines[0]).toBe('a;;b ^dup111');
		expect(lines[1]).toBe(`c;;d ^${result.assigned[0]?.id}`);
	});

	it('replaces an ID another note already owns', () => {
		const result = assign('a;;b ^other1', ['other1']);
		expect(result.text).toBe(`a;;b ^${result.assigned[0]?.id}`);
		expect(result.assigned[0]?.replaced).toBe('other1');
	});

	it('replaces a duplicate callout ID on its own line', () => {
		const result = assign('> [!question] Q\n\n> [!answer]\n> A\n\n^other1', ['other1']);
		expect(result.text.split('\n')[5]).toBe(`^${result.assigned[0]?.id}`);
	});

	it('never reuses an ID already in the note, including hand-made block links', () => {
		// The fixed random stream would produce this ID first.
		const first = assign('x;;y').assigned[0]?.id ?? '';
		const result = assign(`para ^${first}\n\nx;;y`);
		expect(result.assigned[0]?.id).not.toBe(first);
	});

	it('keeps Windows line endings', () => {
		const result = assign('a;;b\r\nc;;d');
		expect(result.text.split('\r\n')).toHaveLength(2);
	});

	it('is idempotent', () => {
		const once = assign('a;;b\n> [!question] Q\n\n> [!answer]\n> A\n').text;
		expect(assign(once).text).toBe(once);
	});

	it('does not touch code blocks', () => {
		const text = '```\nfor(;;){}\n```';
		expect(assign(text).text).toBe(text);
	});
});

describe('assignBlockIds and tags', () => {
	const callouts = (question: string, answer: string, below = '') => `> [!question] ${question}\n\n> [!answer]-\n> ${answer}${below}`;

	it('writes a new ID after the tags on a card', () => {
		const result = assign('q;;a #sec');
		expect(result.text).toBe(`q;;a #sec ^${result.assigned[0]?.id}`);
	});

	it.each([
		['a line', 'q;;a ^abc123 #sec', 'q;;a #sec ^abc123'],
		['an unanswered line', 'q;; ^abc123 #sec', 'q;; #sec ^abc123'],
		['the last line of a callout', callouts('Q', 'A ^abc123 #sec'), callouts('Q', 'A #sec ^abc123')],
		['an ID line, whose tags go to the question', callouts('Q', 'A', '\n\n^abc123 #sec\n\ntext'), callouts('Q #sec', 'A', '\n\n^abc123\n\ntext')],
		['an ID line with tags in front', callouts('Q', 'A', '\n\n#review/x #sec ^abc123'), callouts('Q #review/x #sec', 'A', '\n\n^abc123')],
	])('puts an ID with tags typed beside it last again: %s', (_where, before, after) => {
		const result = assign(before);
		expect(result).toEqual({ text: after, assigned: [] });
		const [old, now] = [before, after].map((text) => parseCards(text, opts)[0]);
		expect(now).toEqual({ ...old, misplacedId: false });
		expect(assign(after).text).toBe(after);
	});

	it('replaces a copied ID that has tags beside it', () => {
		const result = assign('q;;a ^other1 #sec', ['other1']);
		expect(result.text).toBe(`q;;a #sec ^${result.assigned[0]?.id}`);
		expect(result.assigned[0]?.replaced).toBe('other1');
	});
});

describe('assignBlockIds and heading cards', () => {
	it.each([
		['text', '### Q #card/c\nText', '### Q #card/c\n^NEW\n\nText'],
		['a blank line', '### Q #card/c\n\nText', '### Q #card/c\n^NEW\n\nText'],
		['another heading', '### Q #card/c\n### Next', '### Q #card/c\n^NEW\n\n### Next'],
		['nothing', '### Q #card/c', '### Q #card/c\n^NEW'],
		['the end of the note', '### Q #card/c\n', '### Q #card/c\n^NEW\n'],
	])('writes the ID on a line of its own below the heading, if that is followed by %s', (_what, before, after) => {
		const result = assign(before);
		const id = result.assigned[0]?.id ?? '';
		expect(id).toMatch(/^card-[a-z0-9]{6}$/);
		expect(result).toEqual({ text: after.replace('NEW', id), assigned: [{ line: 0, id, replaced: null }] });
	});

	it('changes nothing about the cards in a note but their IDs, and nothing at all the second time', () => {
		const text = [
			'# Joins #card/dbms',
			'Rows that match.',
			'q;;a',
			'> [!question] Q',
			'',
			'> [!answer]-',
			'> A',
			'',
			'## Outer joins #card/dbms #sec',
			'> [!question] Q2',
			'',
			'> [!answer]-',
			'> A2',
			'### Left join #card/dbms',
			'',
			'q3;;;a3',
			'# Keys #card/dbms',
		].join('\r\n');
		const result = assign(text);
		const contents = (from: string) => parseCards(from, opts).map(({ format, front, tags }) => ({ format, front, tags }));
		expect(contents(result.text)).toEqual(contents(text));
		expect(contents(text)).toHaveLength(8);

		const cards = parseCards(result.text, opts);
		expect(cards.map((c) => c.blockId)).toEqual(result.assigned.map((a) => a.id));
		expect(new Set(cards.map((c) => c.blockId)).size).toBe(8);
		expect(cards.filter((c) => c.misplacedId)).toEqual([]);
		for (const c of cards) if (c.format === 'heading') expect(c.idLine).toBe(c.startLine + 1);
		expect(assign(result.text)).toEqual({ text: result.text, assigned: [] });

		// Only ID lines, IDs at the end of a line, and blank lines are new.
		const withoutIds = result.text.split('\r\n').map((line) => line.replace(/ ?\^[a-z0-9-]+$/, ''));
		expect(withoutIds.filter((line) => line !== '')).toEqual(text.split('\r\n').filter((line) => line !== ''));
	});

	it.each([
		['text was typed above it', '### Q #card\nNew\n^card-abc123\n\nText', '### Q #card\n^card-abc123\n\nNew\n\nText'],
		['a paragraph was typed above it', '### Q #card\n\nNew\n\n^card-abc123\n\nText', '### Q #card\n^card-abc123\n\nNew\n\nText'],
		['the blank line below it is gone', '### Q #card\n^card-abc123\nText', '### Q #card\n^card-abc123\n\nText'],
		['a tag was typed beside it', '### Q #card\n^card-abc123 #sec\n\nText', '### Q #card #sec\n^card-abc123\n\nText'],
		['a tag was typed beside it, below a blank line', '### Q #card\n\n#sec ^card-abc123\n\nText', '### Q #card #sec\n^card-abc123\n\nText'],
		['a tag was typed after it on the heading', '### Q #card ^mine #sec\nText', '### Q #card #sec ^mine\nText'],
		['it was pushed to the end of the note', '### Q #card\nNew\n\n^card-abc123', '### Q #card\n^card-abc123\n\nNew\n'],
	])('puts the ID below the heading again when %s', (_what, before, after) => {
		expect(assign(before)).toEqual({ text: after, assigned: [] });
		expect(parseCards(after, opts)[0]).toMatchObject({ front: 'Q', misplacedId: false });
		expect(assign(after).text).toBe(after);
	});

	it('keeps the ID with the heading when a callout card was typed between the two', () => {
		const callout = '> [!question] Q2\n\n> [!answer]-\n> A';
		const result = assign(`### Q #card\n${callout}\n\n^card-abc123\n\nText`);
		const id = result.assigned[0]?.id ?? '';
		expect(result.text).toBe(`### Q #card\n^card-abc123\n\n${callout}\n\n^${id}\n\nText`);
		expect(result.assigned).toEqual([{ line: 1, id, replaced: 'card-abc123' }]);
		expect(assign(result.text)).toEqual({ text: result.text, assigned: [] });
	});

	it('moves an ID that new IDs in between pushed further down', () => {
		const callout = '> [!question] Q2\n\n> [!answer]-\n> A';
		const result = assign(`### Q #card\n${callout}\n\nq;;a\n^card-abc123\n\nText`);
		const [callId, lineId] = result.assigned.map((a) => a.id);
		expect(result.text).toBe(`### Q #card\n^card-abc123\n\n${callout}\n\n^${callId}\n\nq;;a ^${lineId}\n\nText`);
	});

	it.each([
		['in this note', '### A #card\n^card-dup111\n\nText\n\n### B #card\n\n^card-dup111\n\nText', []],
		['in another note', '### B #card\n\n^card-dup111\n\nText', ['card-dup111']],
		['on the heading', '### B #card ^dup111\nText', ['dup111']],
	])('writes a new ID in the place of a copied one: %s', (_where, before, taken) => {
		const result = assign(before, taken);
		const { id, replaced } = result.assigned[0] ?? {};
		expect(id).toMatch(/^card-[a-z0-9]{6}$/);
		expect(result.assigned).toHaveLength(1);
		const at = before.lastIndexOf(`^${replaced}`);
		expect(result.text).toBe(before.slice(0, at) + before.slice(at).replace(`^${replaced}`, `^${id}`));
	});

	it('gives a copy that is out of place a new ID in the right place', () => {
		const result = assign('### Q #card\nNew\n^card-dup111\n\nText', ['card-dup111']);
		expect(result.text).toBe(`### Q #card\n^${result.assigned[0]?.id}\n\nNew\n\nText`);
	});
});
