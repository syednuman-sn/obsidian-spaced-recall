import { splitBlockId } from '../cards/cardMarks';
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

/** The tags and the block ID after a line's text, in any order. */
const TAGS_AND_ID = /(?:\s*(?:#[^\s#;]+|\^[A-Za-z0-9-]+))+\s*$/;

/**
 * Where to put the cursor to edit a card: its first line, or the place for the
 * answer if that is still empty. A question callout with no answer callout
 * gets one of type `answerType`. `card` must come from parsing `text`.
 */
export function editTarget(text: string, card: ParsedCard, answerType: string): EditTarget {
	const lines = splitLines(text);
	const lineAt = (n: number) => lines[n] ?? '';
	const endOf = (n: number): TextPosition => ({ line: n, ch: lineAt(n).replace(TAGS_AND_ID, '').trimEnd().length });

	if (!card.emptyAnswer) return { cursor: { line: card.startLine, ch: 0 }, edit: null };
	if (card.format === 'note') {
		const last = lines.length - 1;
		const end = { line: last, ch: lineAt(last).length };
		if (lineAt(last).trim() === '') return { cursor: end, edit: null };
		// There is only front matter, or tags, which need a blank line below them.
		const gap = last < card.startLine ? '\n' : '\n\n';
		return { cursor: { line: last + gap.length, ch: 0 }, edit: { from: end, to: end, text: gap } };
	}
	if (card.format === 'heading') {
		// The ID line needs a blank line below it, and so does an answer with something after it.
		const hasIdLine = card.idLine !== null && card.idLine > card.startLine;
		const top = hasIdLine ? (card.idLine ?? 0) : card.startLine;
		let next = top + 1;
		while (next < lines.length && lineAt(next).trim() === '') next++;
		const missing = (hasIdLine ? 1 : 0) + 1 + (next < lines.length ? 1 : 0) - (next - top - 1);
		const at = { line: top, ch: lineAt(top).length };
		return {
			cursor: { line: top + (hasIdLine ? 2 : 1), ch: 0 },
			edit: missing > 0 ? { from: at, to: at, text: '\n'.repeat(missing) } : null,
		};
	}
	if (card.format !== 'callout') {
		const at = endOf(card.startLine);
		// In `question;;#sec` the answer still needs a space before the tag.
		const touchesTag = lineAt(at.line).charAt(at.ch) === '#';
		return { cursor: at, edit: touchesTag ? { from: at, to: at, text: ' ' } : null };
	}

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
		// Only `>` is left, perhaps with a tag or an ID after it: put a space before the answer.
		return { cursor: { line: last, ch: at.ch + 1 }, edit: { from: at, to: at, text: ' ' } };
	}

	// An ID at the end of the question must move below the answer, or the card
	// would lose its history.
	const { text: question, id } = splitBlockId(lineAt(questionEnd));
	const parts = [question.trimEnd(), '', `> [!${answerType}]-`, '> '];
	if (id) parts.push('', `^${id}`);
	const next = lines[questionEnd + 1];
	if (next !== undefined && next.trim() !== '') parts.push('');
	const from = { line: questionEnd, ch: 0 };
	const to = { line: questionEnd, ch: lineAt(questionEnd).length };
	return { cursor: { line: questionEnd + 3, ch: 2 }, edit: { from, to, text: parts.join('\n') } };
}
