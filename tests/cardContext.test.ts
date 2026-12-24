import { describe, expect, it } from 'vitest';
import { parseCards, parseNoteCard } from '../src/cards/parser';
import { cardContext } from '../src/review/cardContext';

const options = { questionCalloutTypes: ['question'], answerCalloutTypes: ['answer'], ownTags: [] };
function contextOf(text: string, front: string) {
	const card = parseCards(text, options).find((c) => c.front === front);
	if (!card) throw new Error('no such card');
	return cardContext(text, card);
}

describe('cardContext', () => {
	it('gives the headings above the card and the text around it, without the card', () => {
		const text = '# DB\nintro\n## Old\nx\n## Keys ^ddd\nKeys identify rows.\n\nPK;;unique ^aaa\nMore. ^bbb\nFK;;refers ^ccc #sec\n\n## Next\nno';
		expect(contextOf(text, 'PK')).toEqual({ headings: ['DB', 'Keys'], before: 'Keys identify rows.', after: 'More.\nFK;;refers #sec' });
	});
	it('leaves out the answer of a callout card and its ID line', () => {
		const text = 'Before\n\n> [!question] Q\n\n> [!answer]-\n> secret\n\n^abc123\n\nAfter';
		expect(contextOf(text, 'Q')).toEqual({ headings: [], before: 'Before', after: 'After' });
	});
	it('does not take front matter, or # lines in code, for context', () => {
		const text = '---\ntags: x\n---\n```sh\n# comment\n```\nq;;a';
		expect(contextOf(text, 'q')).toEqual({ headings: [], before: '```sh\n# comment\n```', after: '' });
	});
	it('keeps only nearby lines and never starts inside a code block', () => {
		const code = ['```', ...Array.from({ length: 12 }, (_, i) => `code ${i}`), '```'].join('\n');
		expect(contextOf(`far\n${code}\nnear\nq;;a\nnear2\n${code}`, 'q')).toEqual({ headings: [], before: 'near', after: 'near2' });
	});
	it('gives nothing for a whole-note card, whose surroundings are the answer', () => {
		const text = '# H\nbody';
		expect(cardContext(text, parseNoteCard(text, 'T', 'id1', []))).toEqual({ headings: [], before: '', after: '' });
	});
});
