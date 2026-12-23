import { splitLines } from '../cards/parser';
import type { ParsedCard } from '../cards/types';

export interface TextPosition {
	line: number;
	ch: number;
}

export interface EditTarget {
	/** Where to put the cursor, once `edit` is made. */
	cursor: TextPosition;
	/** A change to make first, so that there is somewhere to write the answer. */
	edit: { from: TextPosition; to: TextPosition; text: string } | null;
}

const TRAILING_ID = /\s+\^[A-Za-z0-9-]+\s*$/;

/**
 * Where to put the cursor to edit a card: its first line, or the place for the
 * answer if that is still empty. A question callout with no answer callout
 * gets one of type `answerType`. `card` must come from parsing `text`.
 */
export function editTarget(text: string, card: ParsedCard, answerType: string): EditTarget {
	const lines = splitLines(text);
	const lineAt = (n: number) => lines[n] ?? '';
	const endOf = (n: number): TextPosition => ({ line: n, ch: lineAt(n).replace(TRAILING_ID, '').trimEnd().length });

	if (card.format === 'note') {
		if (card.startLine < lines.length) return { cursor: { line: card.startLine, ch: 0 }, edit: null };
		// The note ends with its front matter.
		const end = { line: lines.length - 1, ch: lineAt(lines.length - 1).length };
		return { cursor: { line: lines.length, ch: 0 }, edit: { from: end, to: end, text: '\n' } };
	}
	if (!card.emptyAnswer) return { cursor: { line: card.startLine, ch: 0 }, edit: null };
	if (card.format !== 'callout') return { cursor: endOf(card.startLine), edit: null };

	const lastQuoted = (start: number) => {
		let n = start;
		while (lineAt(n + 1).startsWith('>')) n++;
		return n;
	};
	const questionEnd = lastQuoted(card.startLine);

	if (card.hasAnswerBlock) {
		let header = questionEnd + 1;
		while (lineAt(header).trim() === '') header++;
		const last = lastQuoted(header);
		const at = endOf(last);
		if (last === header) return { cursor: { line: last + 1, ch: 2 }, edit: { from: at, to: at, text: '\n> ' } };
		if (lineAt(last) === '> ') return { cursor: { line: last, ch: 2 }, edit: null };
		// Only `>` is left, perhaps with an ID after it: put a space before the answer.
		return { cursor: { line: last, ch: at.ch + 1 }, edit: { from: at, to: at, text: ' ' } };
	}

	// An ID at the end of the question must move below the answer, or the card
	// would lose its history.
	const from = endOf(questionEnd);
	const to = { line: questionEnd, ch: lineAt(questionEnd).length };
	const id = lineAt(questionEnd).slice(from.ch).trim();
	const parts = ['', '', `> [!${answerType}]-`, '> '];
	if (id !== '') parts.push('', id);
	const next = lines[questionEnd + 1];
	if (next !== undefined && next.trim() !== '') parts.push('');
	return { cursor: { line: questionEnd + 3, ch: 2 }, edit: { from, to, text: parts.join('\n') } };
}
