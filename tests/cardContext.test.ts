import { describe, expect, it } from 'vitest';
import { parseCards, parseNoteCard } from '../src/cards/parser';
import { cardContext } from '../src/review/cardContext';

const options = { questionCalloutTypes: ['question'], answerCalloutTypes: ['answer'], cardTag: 'card', ownTags: ['review', 'card', 'sec'] };
function contextOf(text: string, front: string) {
	const card = parseCards(text, options).find((c) => c.front === front);
	if (!card) throw new Error('no such card');
	return cardContext(text, card, options.ownTags);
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
		expect(cardContext(text, parseNoteCard(text, 'T', 'id1', []), [])).toEqual({ headings: [], before: '', after: '' });
	});
	it('leaves the tags that are for the plugin out of the headings', () => {
		expect(contextOf('# #card/dbms Joins #hard #sec ##\n^card-abc123\n\nq;;a', 'q').headings).toEqual(['Joins #hard']);
	});

	describe('of a heading card', () => {
		it('is the headings that it is under and the text that leads up to it, never its answer', () => {
			const text = '# DB\n## Keys\nKeys identify rows.\n\n### PK #card\n^card-abc123\n\nsecret\n#### Part\nsecret\n\n### Next\nno';
			expect(contextOf(text, 'PK')).toEqual({ headings: ['DB', 'Keys'], before: 'Keys identify rows.', after: '' });
		});
		it('leaves out the heading next to it and its text', () => {
			const text = '# DB\n### Other\nother text\n### PK #card\nsecret';
			expect(contextOf(text, 'PK')).toEqual({ headings: ['DB'], before: '', after: '' });
			expect(contextOf('### Other\nother text\n## PK #card\nsecret', 'PK')).toEqual({ headings: [], before: '', after: '' });
			const long = 'other text\n'.repeat(12);
			expect(contextOf(`# DB\n### Other\n${long}### PK #card\nsecret`, 'PK')).toEqual({ headings: ['DB'], before: '', after: '' });
			expect(contextOf(`# Other\n${long}# PK #card\nsecret`, 'PK')).toEqual({ headings: [], before: '', after: '' });
		});
		it('is the start of the note if there is no heading above it', () => {
			expect(contextOf('---\ntags: x\n---\nIntro\n\n### PK #card\nsecret', 'PK')).toEqual({ headings: [], before: 'Intro', after: '' });
		});
	});
});
