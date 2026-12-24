import { describe, expect, it } from 'vitest';
import { readIdLine, splitBlockId, withoutOwnTags } from '../src/cards/cardMarks';

describe('splitBlockId', () => {
	it('takes the ID off the end of a line', () => {
		expect(splitBlockId('q;;a #sec ^ab12cd  ')).toEqual({ text: 'q;;a #sec', id: 'ab12cd', tagsAfterId: false });
	});

	it('finds the ID in front of tags typed after it, and keeps those tags', () => {
		expect(splitBlockId('q;;a ^ab12cd #sec #hard')).toEqual({ text: 'q;;a #sec #hard', id: 'ab12cd', tagsAfterId: true });
	});

	it('leaves a line without one alone', () => {
		for (const line of ['q;;x^2', 'q;;a ^ab12cd and more', 'q;;a #sec']) expect(splitBlockId(line)).toEqual({ text: line, id: null, tagsAfterId: false });
	});
});

describe('readIdLine', () => {
	it('reads a line with only an ID, and any tags beside it', () => {
		expect(readIdLine('^ab12cd')).toEqual({ id: 'ab12cd', tags: [] });
		expect(readIdLine('^ab12cd #sec')).toEqual({ id: 'ab12cd', tags: ['#sec'] });
		expect(readIdLine('#review/dbms #sec ^ab12cd ')).toEqual({ id: 'ab12cd', tags: ['#review/dbms', '#sec'] });
	});

	it('ignores every other line', () => {
		for (const line of ['', 'text ^ab12cd', '#sec', '^ab12cd text', '# Title ^ab12cd']) expect(readIdLine(line)).toBeNull();
	});
});

describe('withoutOwnTags', () => {
	const clean = (text: string) => withoutOwnTags(text, ['review', 'card', 'sec']);

	it('takes them off both ends of a text', () => {
		expect(clean('X is a superkey #sec')).toBe('X is a superkey');
		expect(clean('#review/dbms What is BCNF? #Sec')).toBe('What is BCNF?');
		expect(clean('#sec')).toBe('');
	});

	it('keeps the tags of the user', () => {
		expect(clean('X is a superkey #hard #sec #exam-2')).toBe('X is a superkey #hard #exam-2');
		expect(clean('#section 1')).toBe('#section 1');
	});

	it('keeps a tag inside a sentence', () => {
		expect(clean('The #sec tag marks a card')).toBe('The #sec tag marks a card');
	});

	it('keeps the line breaks after them', () => {
		expect(clean('#card/dbms #sec\n\n# Joins\ntext')).toBe('# Joins\ntext');
		expect(clean('#hard #card\n\n# Joins')).toBe('#hard\n\n# Joins');
	});
});
