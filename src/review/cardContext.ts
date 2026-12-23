import { ID_LINE, maskedLines, splitLines } from '../cards/parser';
import type { ParsedCard } from '../cards/types';

/** How many lines to show on each side of the card. */
const CONTEXT_LINES = 8;
const HEADING = /^(#{1,6})\s+(.*)$/;
const TRAILING_ID = /\s\^[A-Za-z0-9-]+\s*$/;

/** Where a card sits in its note. The card itself is left out, so this never gives away its answer. */
export interface CardContext {
	/** Headings above the card, outermost first. */
	headings: string[];
	/** Markdown just before and after the card, within the same section. */
	before: string;
	after: string;
}

export function cardContext(text: string, card: ParsedCard): CardContext {
	if (card.format === 'note') return { headings: [], before: '', after: '' };
	const lines = splitLines(text);
	const masked = maskedLines(lines);
	const heading = (n: number) => (masked[n] ? null : HEADING.exec(lines[n] ?? ''));

	const headings: string[] = [];
	let level = 7;
	for (let n = card.startLine - 1; n >= 0 && level > 1; n--) {
		const m = heading(n);
		if (!m?.[1] || m[1].length >= level) continue;
		level = m[1].length;
		headings.unshift((m[2] ?? '').replace(TRAILING_ID, '').trim());
	}

	let from = card.startLine;
	const first = Math.max(frontMatterEnd(lines), card.startLine - CONTEXT_LINES);
	while (from > first && !heading(from - 1)) from--;
	// Half a code or math block would not render, so leave it out.
	while (from < card.startLine && masked[from] && masked[from - 1] && from > frontMatterEnd(lines)) from++;

	let to = card.endLine;
	const last = Math.min(lines.length - 1, card.endLine + CONTEXT_LINES);
	while (to < last && !heading(to + 1)) to++;
	while (to > card.endLine && masked[to] && masked[to + 1]) to--;

	return { headings, before: excerpt(lines.slice(from, card.startLine)), after: excerpt(lines.slice(card.endLine + 1, to + 1)) };
}

function frontMatterEnd(lines: string[]): number {
	if (lines[0]?.trim() !== '---') return 0;
	return lines.findIndex((l, n) => n > 0 && (l.trim() === '---' || l.trim() === '...')) + 1;
}

function excerpt(lines: string[]): string {
	return lines
		.filter((l) => !ID_LINE.test(l))
		.map((l) => l.replace(TRAILING_ID, ''))
		.join('\n')
		.trim();
}
