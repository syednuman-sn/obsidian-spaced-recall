import { describe, expect, it } from 'vitest';
import { findCard, maskedLines, parseCards, parseInlineLine, parseNoteCard, splitLines } from '../src/cards/parser';

const opts = { questionCalloutTypes: ['question'], answerCalloutTypes: ['answer'], cardTag: 'card', ownTags: ['review', 'card', 'sec'] };
const parse = (text: string) => parseCards(text, opts);

describe('inline cards', () => {
	it('parses a basic card', () => {
		const [card] = parse('What is 2+2?;;4');
		expect(card).toMatchObject({ format: 'basic', front: 'What is 2+2?', back: '4', emptyAnswer: false, blockId: null, startLine: 0, endLine: 0 });
	});

	it('parses a reversed card with ;;;', () => {
		expect(parse('Paris;;;Capital of France')[0]).toMatchObject({ format: 'reversed', front: 'Paris', back: 'Capital of France' });
	});

	it('trims whitespace around both sides', () => {
		expect(parse('  front  ;;   back  ')[0]).toMatchObject({ front: 'front', back: 'back' });
	});

	it('ignores the old :: separator', () => {
		expect(parse('front::back\nfront:::back')).toEqual([]);
	});

	it('ignores four or more semicolons', () => {
		expect(parse('a;;;;b')).toEqual([]);
	});

	it('splits on the first separator only', () => {
		expect(parse('a;;b;;c')[0]).toMatchObject({ front: 'a', back: 'b;;c' });
	});

	it('keeps a card with an empty answer and marks it', () => {
		const [card] = parse('Define normalization;;');
		expect(card).toMatchObject({ front: 'Define normalization', back: '', emptyAnswer: true });
	});

	it('marks an answer that is only whitespace as empty', () => {
		expect(parse('q;;   ')[0]?.emptyAnswer).toBe(true);
	});

	it('needs a front', () => {
		expect(parse(';;answer')).toEqual([]);
		expect(parse('- ;;answer')).toEqual([]);
	});

	it('reads a trailing block ID and leaves it out of the answer', () => {
		expect(parse('q;;a ^ab12cd')[0]).toMatchObject({ back: 'a', blockId: 'ab12cd' });
	});

	it('reads a block ID on a card with an empty answer', () => {
		expect(parse('q;; ^ab12cd')[0]).toMatchObject({ back: '', emptyAnswer: true, blockId: 'ab12cd' });
	});

	it('does not take ^ inside the answer as an ID', () => {
		expect(parse('q;;x^2')[0]).toMatchObject({ back: 'x^2', blockId: null });
	});

	it('strips list markers, task boxes and heading marks from the front', () => {
		expect(parse('- q1;;a')[0]?.front).toBe('q1');
		expect(parse('* q2;;a')[0]?.front).toBe('q2');
		expect(parse('3. q3;;a')[0]?.front).toBe('q3');
		expect(parse('- [ ] q4;;a')[0]?.front).toBe('q4');
		expect(parse('## q5;;a')[0]?.front).toBe('q5');
	});

	it('ignores separators inside inline code and math', () => {
		expect(parse('Use `for(;;)` to loop')).toEqual([]);
		expect(parse('Math $a;;b$ here')).toEqual([]);
		expect(parse('`a;;b` means;;something')[0]).toMatchObject({ front: '`a;;b` means', back: 'something' });
	});

	it('ignores fenced code, display math, comments and front matter', () => {
		const text = [
			'---',
			'title: a;;b',
			'---',
			'```c',
			'for (;;) {}',
			'```',
			'~~~',
			'x;;y',
			'~~~',
			'$$',
			'a;;b',
			'$$',
			'%%',
			'hidden;;card',
			'%%',
			'real;;card',
		].join('\n');
		const cards = parse(text);
		expect(cards).toHaveLength(1);
		expect(cards[0]).toMatchObject({ front: 'real', startLine: 15 });
	});

	it('ignores table rows and plain quotes', () => {
		expect(parse('| a;;b | c |')).toEqual([]);
		expect(parse('> quoted;;text')).toEqual([]);
	});

	it('collects tags written on the card', () => {
		expect(parse('q #review/dbms;;a #hard')[0]?.tags.sort()).toEqual(['hard', 'review/dbms']);
	});

	it('does not count #1 or tags in code as tags', () => {
		expect(parse('issue #1;;`#nope` fixed')[0]?.tags).toEqual([]);
	});

	it('finds several cards with their line numbers', () => {
		const cards = parse('intro\na;;b\n\nc;;;d\n');
		expect(cards.map((c) => [c.front, c.startLine])).toEqual([
			['a', 1],
			['c', 3],
		]);
	});

	it('handles Windows line endings', () => {
		const cards = parse('a;;b\r\nc;;d ^xy12ab\r\n');
		expect(cards.map((c) => [c.back, c.blockId])).toEqual([
			['b', null],
			['d', 'xy12ab'],
		]);
	});

	it('parseInlineLine returns null for plain text', () => {
		expect(parseInlineLine('nothing here', 0, [])).toBeNull();
	});
});

describe('callout cards', () => {
	it('pairs a question callout with the answer callout after it', () => {
		const text = ['> [!question] What is a primary key?', '', '> [!answer]-', '> A column that uniquely identifies a row.'].join('\n');
		const [card] = parse(text);
		expect(card).toMatchObject({
			format: 'callout',
			front: 'What is a primary key?',
			back: 'A column that uniquely identifies a row.',
			emptyAnswer: false,
			hasAnswerBlock: true,
			startLine: 0,
			endLine: 3,
		});
	});

	it('pairs callouts with no blank line between them', () => {
		const text = '> [!question] Q\n> [!answer]- \n> A';
		// Two callouts with no blank line are one blockquote in Markdown, so the
		// second header is body text of the question, not an answer.
		expect(parse(text)[0]).toMatchObject({ hasAnswerBlock: false });
	});

	it('joins a multi-line question and answer', () => {
		const text = ['> [!question] Title line', '> more question', '', '> [!answer]-', '> line 1', '> line 2'].join('\n');
		expect(parse(text)[0]).toMatchObject({ front: 'Title line\nmore question', back: 'line 1\nline 2' });
	});

	it('keeps a card whose answer callout is empty', () => {
		const text = '> [!question] Explain 3NF\n\n> [!answer]-\n>';
		expect(parse(text)[0]).toMatchObject({ back: '', emptyAnswer: true, hasAnswerBlock: true });
	});

	it('keeps a question with no answer callout, marked empty', () => {
		expect(parse('> [!question] Lonely?\n\nSome text')[0]).toMatchObject({
			front: 'Lonely?',
			back: '',
			emptyAnswer: true,
			hasAnswerBlock: false,
			endLine: 0,
		});
	});

	it('uses the answer title when the answer body is empty', () => {
		expect(parse('> [!question] 6*7?\n\n> [!answer]- 42')[0]?.back).toBe('42');
	});

	it('matches callout types case-insensitively and accepts + and - folds', () => {
		expect(parse('> [!Question]+ Q\n\n> [!ANSWER]- \n> A')[0]).toMatchObject({ front: 'Q', back: 'A' });
	});

	it('uses configured callout types', () => {
		const custom = { questionCalloutTypes: ['faq', 'q'], answerCalloutTypes: ['a'], cardTag: 'card', ownTags: [] };
		expect(parseCards('> [!faq] Q\n\n> [!a]\n> A', custom)[0]).toMatchObject({ front: 'Q', back: 'A' });
		expect(parseCards('> [!question] Q\n\n> [!answer]\n> A', custom)).toEqual([]);
	});

	it('ignores other callouts and does not read cards inside them', () => {
		expect(parse('> [!note] a;;b\n> c;;d')).toEqual([]);
	});

	it('ignores an answer callout on its own', () => {
		expect(parse('> [!answer]\n> A')).toEqual([]);
	});

	it('reads a block ID on its own line after the callouts', () => {
		const text = '> [!question] Q\n\n> [!answer]-\n> A\n\n^ab12cd\n\nnext;;card';
		const cards = parse(text);
		expect(cards[0]).toMatchObject({ blockId: 'ab12cd', endLine: 5, back: 'A' });
		expect(cards[1]).toMatchObject({ front: 'next', startLine: 7 });
	});

	it('reads a block ID directly after the callout', () => {
		expect(parse('> [!question] Q\n\n> [!answer]-\n> A\n^ab12cd')[0]).toMatchObject({ blockId: 'ab12cd', endLine: 4 });
	});

	it('reads a block ID at the end of the last callout line', () => {
		expect(parse('> [!question] Q\n\n> [!answer]-\n> A ^ab12cd')[0]).toMatchObject({ blockId: 'ab12cd', back: 'A' });
	});

	it.each(['> [!answer]- ^abc123', '> [!answer]-\n> ^abc123'])('does not take an ID in an empty answer callout as the answer: %j', (answer) => {
		expect(parse(`> [!question] Q\n\n${answer}`)[0]).toMatchObject({ back: '', emptyAnswer: true, blockId: 'abc123' });
	});

	it('reads a block ID on a lone question', () => {
		expect(parse('> [!question] Q\n\n^ab12cd')[0]).toMatchObject({ blockId: 'ab12cd', hasAnswerBlock: false });
	});

	it('does not pair across other content', () => {
		const cards = parse('> [!question] Q\n\nparagraph\n\n> [!answer]\n> A');
		expect(cards).toHaveLength(1);
		expect(cards[0]).toMatchObject({ hasAnswerBlock: false, emptyAnswer: true });
	});

	it('ignores callouts inside code blocks', () => {
		expect(parse('```\n> [!question] Q\n```')).toEqual([]);
	});

	it('collects tags from both callouts', () => {
		expect(parse('> [!question] Q #review/dbms\n\n> [!answer]\n> A #tricky')[0]?.tags.sort()).toEqual(['review/dbms', 'tricky']);
	});

	it('parses inline cards around callout cards', () => {
		const text = 'a;;b\n> [!question] Q\n\n> [!answer]\n> A\n\nc;;d';
		expect(parse(text).map((c) => c.format)).toEqual(['basic', 'callout', 'basic']);
	});
});

describe('tags for the plugin on a card', () => {
	const question = '> [!question] BCNF?';
	const answer = '> [!answer]-\n> X is a superkey';

	it.each([
		['BCNF?;;X is a superkey #sec ^ab12cd', false],
		['BCNF?;;X is a superkey ^ab12cd #sec', true],
		['BCNF? #sec;;X is a superkey ^ab12cd', false],
		[`${question} #sec\n\n${answer}\n\n^ab12cd`, false],
		[`${question}\n\n${answer} #sec\n\n^ab12cd`, false],
		[`${question}\n\n${answer}\n> #sec\n\n^ab12cd`, false],
		[`${question}\n\n${answer} ^ab12cd #sec`, true],
		[`${question}\n\n${answer}\n\n^ab12cd #sec`, true],
		[`${question}\n\n${answer}\n\n#sec ^ab12cd`, true],
	])('are read, but not shown: %j', (text, misplacedId) => {
		expect(parse(text)).toHaveLength(1);
		expect(parse(text)[0]).toMatchObject({ front: 'BCNF?', back: 'X is a superkey', blockId: 'ab12cd', tags: ['sec'], misplacedId });
	});

	it('do not count as an answer', () => {
		for (const text of ['BCNF?;; #sec ^ab12cd', 'BCNF?;;#sec', `${question}\n\n> [!answer]- #sec`, `${question}\n\n> [!answer]-\n> #sec`]) {
			expect(parse(text)[0]).toMatchObject({ front: 'BCNF?', back: '', emptyAnswer: true, tags: ['sec'] });
		}
	});

	it('leave the tags of the user in place', () => {
		expect(parse('#review/dbms BCNF? #hard;;X is a superkey #sec #tip')[0]).toMatchObject({
			front: 'BCNF? #hard',
			back: 'X is a superkey #tip',
			tags: ['review/dbms', 'hard', 'sec', 'tip'],
		});
	});

	it('are taken off the title of a question that has more lines', () => {
		expect(parse(`${question} #sec\n> For any relation.\n\n${answer}`)[0]?.front).toBe('BCNF?\nFor any relation.');
	});

	it('do not make a question on their own', () => {
		expect(parse('- #sec;;answer')).toEqual([]);
	});
});

describe('whole-note cards', () => {
	it('uses the title as the front and the body as the back', () => {
		const card = parseNoteCard('---\ntags: [card]\n---\n\nBody text\n', 'B-trees', 'abc123', []);
		expect(card).toMatchObject({ format: 'note', front: 'B-trees', back: 'Body text', emptyAnswer: false, blockId: 'abc123', startLine: 3 });
	});

	it('marks an empty note as an empty answer', () => {
		expect(parseNoteCard('---\na: 1\n---\n', 'T', null, [])).toMatchObject({ back: '', emptyAnswer: true, blockId: null });
	});

	it('leaves the tags for the plugin out of the body', () => {
		expect(parseNoteCard('#card/dbms #sec\n\nBody text', 'T', null, opts.ownTags).back).toBe('Body text');
		expect(parseNoteCard('#card/dbms', 'T', null, opts.ownTags)).toMatchObject({ back: '', emptyAnswer: true });
	});
});

describe('maskedLines', () => {
	it('masks an unclosed fence to the end of the note', () => {
		expect(maskedLines(splitLines('a\n```\nb\nc'))).toEqual([false, true, true, true]);
	});

	it('treats one-line $$math$$ and %%comment%% as closed', () => {
		expect(maskedLines(splitLines('$$x$$\na\n%%c%%\nb'))).toEqual([true, false, true, false]);
	});
});

describe('findCard', () => {
	it('finds a card by its ID after lines have moved', () => {
		const [card] = parse('q;;a ^abc');
		expect(card && findCard('x\ny\nq2;;b\nq;;edited ^abc', card, opts)).toMatchObject({ startLine: 3, back: 'edited' });
		expect(card && findCard('nothing', card, opts)).toBeNull();
	});

	it('reads a whole-note card again', () => {
		const card = parseNoteCard('old', 'T', 'abc', []);
		expect(findCard('---\na: b\n---\nnew', card, opts)).toMatchObject({ format: 'note', back: 'new', startLine: 3, blockId: 'abc' });
	});
});
