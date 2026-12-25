import { readIdLine, splitBlockId, withoutOwnTags } from '../cards/cardMarks';
import { readHeading } from '../cards/headingCards';
import { maskedLines, splitLines } from '../cards/parser';
import type { ParsedCard } from '../cards/types';

/** How many lines to show on each side of the card. */
const CONTEXT_LINES = 8;

/** Where a card sits in its note. The card itself is left out, so this never gives away its answer. */
export interface CardContext {
	/** Headings above the card, outermost first. */
	headings: string[];
	/** Markdown just before and after the card, within the same section. */
	before: string;
	after: string;
}

/** `ownTags` are the plugin's own tags, which are left out of the headings. */
export function cardContext(text: string, card: ParsedCard, ownTags: string[]): CardContext {
	if (card.format === 'note') return { headings: [], before: '', after: '' };
	const lines = splitLines(text);
	const masked = maskedLines(lines);
	const heading = (n: number) => (masked[n] ? null : readHeading(lines[n] ?? ''));

	const headings: string[] = [];
	// A heading card is only under headings of a level above its own. Other cards can be under any.
	const ownLevel = card.format === 'heading' ? (heading(card.startLine)?.level ?? 7) : 7;
	let level = ownLevel;
	for (let n = card.startLine - 1; n >= 0 && level > 1; n--) {
		const found = heading(n);
		if (!found || found.level >= level) continue;
		level = found.level;
		headings.unshift(withoutOwnTags(found.text, ownTags));
	}

	let from = card.startLine;
	let above = card.startLine - 1;
	while (above >= 0 && !heading(above)) above--;
	// The text above a heading card can be about the heading next to it.
	const isApart = (heading(above)?.level ?? 0) >= ownLevel;
	const first = isApart ? from : Math.max(frontMatterEnd(lines), from - CONTEXT_LINES);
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
		.filter((l) => !readIdLine(l))
		.map((l) => splitBlockId(l).text)
		.join('\n')
		.trim();
}
