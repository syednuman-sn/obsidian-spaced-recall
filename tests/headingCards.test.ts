import { describe, expect, it } from 'vitest';
import { parseCards } from '../src/cards/parser';

const opts = { questionCalloutTypes: ['question'], answerCalloutTypes: ['answer'], cardTag: 'card', ownTags: ['review', 'card', 'sec'] };
const parse = (text: string) => parseCards(text, opts);

describe('heading cards', () => {
	it('ask the heading and answer with the text under it', () => {
		const cards = parse('### Operator precedence in C #card/c\nPostfix first.\n\nThen unary.\n\n### Some normal heading\nNot a card.');
		expect(cards).toEqual([
			{
				format: 'heading',
				front: 'Operator precedence in C',
				back: 'Postfix first.\n\nThen unary.',
				emptyAnswer: false,
				blockId: null,
				idLine: null,
				misplacedId: false,
				startLine: 0,
				endLine: 3,
				hasAnswerBlock: true,
				tags: ['card/c'],
			},
		]);
	});

	it('go on until the next heading of the same level or above', () => {
		expect(parse('## A #card\na\n### B\nb\n## C\nc')[0]?.back).toBe('a\n### B\nb');
		expect(parse('## A #card\na\n### B\nb\n# C\nc')[0]?.back).toBe('a\n### B\nb');
	});

	it('need the card tag on the heading itself', () => {
		for (const text of ['### Q\n#card/c\ntext', '### Q #cards\ntext', '### Q #review/c\ntext', '### What `#card` does\ntext', 'Q #card/c\ntext']) {
			expect(parse(text)).toEqual([]);
		}
	});

	it('can have the tag at the start, and tags of the user', () => {
		expect(parse('### #card/c What is BCNF? #hard\ntext')[0]).toMatchObject({ front: 'What is BCNF? #hard', tags: ['card/c', 'hard'] });
	});

	it('need a question besides the tags', () => {
		expect(parse('### #card/c\ntext')).toEqual([]);
	});

	it('leave out the closing marks that a heading may have', () => {
		expect(parse('## Keys #card ##\ntext')[0]?.front).toBe('Keys');
	});

	it('can be indented by up to three spaces, as in Obsidian', () => {
		expect(parse('   ### Q #card\na\n  ### Next\nb')).toMatchObject([{ front: 'Q', back: 'a' }]);
		expect(parse('    ### Q #card\na')).toEqual([]);
	});

	it('do not end at a # line in code or in a comment', () => {
		const section = '```python\n# not a heading\n```\n%%\n# nor this\n%%\nend';
		expect(parse(`### Loops #card/c\n${section}\n### Next`)[0]?.back).toBe(section);
	});

	it('are not read from code', () => {
		expect(parse('```\n### Q #card\n```')).toEqual([]);
	});

	it('leave the cards inside them as they are', () => {
		const cards = parse('### Joins #card/dbms\nq;;a ^abc123\n\n#### Outer joins #card/dbms\nKeep every row.');
		expect(cards.map((c) => [c.format, c.front, c.back, c.blockId])).toEqual([
			['heading', 'Joins', 'q;;a\n\n#### Outer joins #card/dbms\nKeep every row.', null],
			['basic', 'q', 'a', 'abc123'],
			['heading', 'Outer joins', 'Keep every row.', null],
		]);
	});

	it('leave the IDs of other blocks out of the answer, as some would show up as text, but not what looks like one in code', () => {
		const section = 'q;;a ^abc123 #sec\nr;;b ^def456\n\n| a |\n| - |\n\n^table1\n\n```c\nx = a ^b\n```';
		expect(parse(`### Q #card\n^card-abc123\n\n${section}`)[0]?.back).toBe('q;;a #sec\nr;;b\n\n| a |\n| - |\n\n\n```c\nx = a ^b\n```');
	});

	it('are one-line cards if the heading holds both sides', () => {
		expect(parse('## q;;a #card/c\ntext')).toMatchObject([{ format: 'basic', front: 'q', back: 'a' }]);
	});

	it.each(['### Q #card/c', '### Q #card/c\n\n### Next', '### Q #card/c\n^card-abc123\n\n', '### Q #card/c\n#sec\n'])('are kept when there is no answer yet: %j', (text) => {
		expect(parse(text)[0]).toMatchObject({ front: 'Q', back: '', emptyAnswer: true });
	});

	it.each(['---', '***', '___', '- - -', '---\n\n---'])('leave out a dividing line at the end of the section: %j', (divider) => {
		expect(parse(`### Q #card/c\nText\n\n${divider}\n\n### Next`)[0]).toMatchObject({ back: 'Text', emptyAnswer: false });
		expect(parse(`### Q #card/c\n\n${divider}\n\n### Next`)[0]).toMatchObject({ back: '', emptyAnswer: true });
	});

	it('keep a dividing line in the middle of the section, and what only looks like one', () => {
		expect(parse('### Q #card/c\na\n\n---\n\nb')[0]?.back).toBe('a\n\n---\n\nb');
		expect(parse('### Q #card/c\na ---')[0]?.back).toBe('a ---');
		expect(parse('### Q #card/c\n--')[0]?.back).toBe('--');
	});

	it('work with Windows line endings', () => {
		expect(parse('### Q #card/c\r\n^card-abc123\r\n\r\nText\r\n')[0]).toMatchObject({ front: 'Q', back: 'Text', blockId: 'card-abc123' });
	});
});

describe('the ID of a heading card', () => {
	it.each([
		['right below the heading', '### Q #card/c\n^card-abc123\n\nText', 'card-abc123', 1],
		['below a blank line', '### Q #card/c\n\n^card-abc123\n\nText', 'card-abc123', 2],
		['right above a sub-heading', '### Q #card/c\n^card-abc123\n#### Text', 'card-abc123', 1],
		['at the end of the heading, if the user put it there', '### Q #card/c ^mine\nText', 'mine', 0],
		['below the heading, if the user made it', '### Q #card/c\n^mine\n\nText', 'mine', 1],
	])('is read %s', (_where, text, blockId, idLine) => {
		const [card] = parse(text);
		expect(card).toMatchObject({ front: 'Q', blockId, idLine, misplacedId: false });
		expect(card?.back.replace('#### ', '')).toBe('Text');
	});

	it.each([
		['text', '### Q #card/c\ntyped\n^card-abc123\n\nText', 'typed\n\nText'],
		['a paragraph', '### Q #card/c\n\ntyped\n\n^card-abc123\n\nText', 'typed\n\n\nText'],
		['a new sub-heading', '### Q #card/c\n#### Part 1\ntyped\n\n^card-abc123\n\nText', '#### Part 1\ntyped\n\n\nText'],
		['code', '### Q #card/c\n```\nx\n```\n^card-abc123\n\nText', '```\nx\n```\n\nText'],
	])('is found again after %s was typed above it', (_what, text, back) => {
		expect(parse(text)[0]).toMatchObject({ blockId: 'card-abc123', misplacedId: true, back });
	});

	it('is out of place without a blank line below it, as Obsidian does not know it then', () => {
		expect(parse('### Q #card/c\n^card-abc123\nText')[0]).toMatchObject({ blockId: 'card-abc123', misplacedId: true, back: 'Text' });
	});

	it('can have tags typed beside it, which are about the card', () => {
		expect(parse('### Q #card/c\n^card-abc123 #sec\n\nText')[0]).toMatchObject({ blockId: 'card-abc123', misplacedId: true, back: 'Text', tags: ['card/c', 'sec'] });
		expect(parse('### Q #card/c ^mine #sec\nText')[0]).toMatchObject({ front: 'Q', blockId: 'mine', misplacedId: true, tags: ['card/c', 'sec'] });
	});

	it.each([
		['a table', '### Q #card/c\n| a |\n| - |\n\n^table1'],
		['a callout card', '### Q #card/c\n> [!question] Q2\n\n> [!answer]-\n> A\n\n^abc123'],
		['a line', '### Q #card/c\nText ^card-line11'],
		['a heading card in the section', '### Q #card/c\nText\n\n#### Sub #card/c\n^card-sub111\n\nMore'],
		['the next section', '### Q #card/c\nText\n\n### Next #card/c\n^card-next11\n\nMore'],
		['code', '### Q #card/c\n```\n^card-code11\n```'],
	])('is never taken from %s', (_what, text) => {
		expect(parse(text)[0]).toMatchObject({ front: 'Q', blockId: null, idLine: null, misplacedId: false });
	});
});
