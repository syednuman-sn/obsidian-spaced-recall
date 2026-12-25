import { readIdLine, splitBlockId, tagsIn, withoutOwnTags } from './cardMarks';
import { isTagUnder } from './decks';
import type { ParsedCard } from './types';

/** A heading, without the closing `#` marks that it may have. */
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
/** A heading, or one in a quote or a list, which has no section of its own. */
const HEADING_ANYWHERE = /^[\s>]*(?:(?:[-*+]|\d+[.)])[\s>]+)*#{1,6}\s/;
/** Lines such as `---` at the end of a text. They stand between two sections and belong to neither. */
const DIVIDERS_AT_END = /(?:(?:^|\n)[ \t]*([-*_])(?:[ \t]*\1){2,}\s*)+$/;

/**
 * What the IDs that the plugin writes below headings start with. It tells them
 * from the IDs of other blocks, so that a card keeps its ID when text is typed
 * between the two.
 */
export const HEADING_ID_PREFIX = 'card-';

/** A note's lines, and which of them are code, math, comments or front matter. */
export interface NoteLines {
	lines: string[];
	masked: boolean[];
}

export interface Heading {
	/** From 1 to 6. */
	level: number;
	/** The text after the `#` marks, with any tags but without a block ID. */
	text: string;
}

export function readHeading(line: string): Heading | null {
	const m = HEADING.exec(splitBlockId(line).text);
	return m?.[1] ? { level: m[1].length, text: m[2] ?? '' } : null;
}

/** True for any heading, also for one that cannot be a card because it is in a quote or a list. */
export function looksLikeHeading(line: string): boolean {
	return HEADING_ANYWHERE.test(line);
}

function headingAt({ lines, masked }: NoteLines, n: number): Heading | null {
	return masked[n] ? null : readHeading(lines[n] ?? '');
}

function isBlank(line: string | undefined): boolean {
	return (line ?? '').trim() === '';
}

interface FoundId {
	id: string;
	line: number;
	tags: string[];
	misplaced: boolean;
}

/**
 * Finds the ID of the card whose section goes from `start` to `end`. Its place
 * is the line below the heading, with a blank line after it.
 */
function findId(note: NoteLines, start: number, end: number, isCard: (heading: Heading) => boolean): FoundId | null {
	const { id, tagsAfterId } = splitBlockId(note.lines[start] ?? '');
	if (id) return { id, line: start, tags: [], misplaced: tagsAfterId };

	let isFirst = true;
	for (let n = start + 1; n <= end; n++) {
		const line = note.lines[n] ?? '';
		if (isBlank(line)) continue;
		const found = note.masked[n] ? null : readIdLine(line);
		if (found && (isFirst || found.id.startsWith(HEADING_ID_PREFIX))) {
			const isClosed = isBlank(note.lines[n + 1]) || headingAt(note, n + 1) !== null;
			return { ...found, line: n, misplaced: !isFirst || !isClosed || found.tags.length > 0 };
		}
		const heading = headingAt(note, n);
		if (heading && isCard(heading)) return null;
		isFirst = false;
	}
	return null;
}

/** The lines from `from` to `to` without any block IDs, as Obsidian shows some of those as text. */
function sectionText({ lines, masked }: NoteLines, from: number, to: number): string {
	const kept: string[] = [];
	for (let n = from; n <= to; n++) {
		const line = lines[n] ?? '';
		if (masked[n]) kept.push(line);
		else if (!readIdLine(line)) kept.push(splitBlockId(line).text);
	}
	return kept.join('\n');
}

/**
 * Parses the heading at `start` as a card: the text under it is the answer, up
 * to the next heading of the same level or above. Returns null if the heading
 * does not have the card tag. Cards in the section stay cards of their own.
 */
export function parseHeadingCard(note: NoteLines, start: number, { cardTag, ownTags }: { cardTag: string; ownTags: string[] }): ParsedCard | null {
	const isCard = ({ text }: Heading) => tagsIn([text]).some((tag) => isTagUnder(tag, cardTag));
	const heading = headingAt(note, start);
	if (!heading || !isCard(heading)) return null;
	const front = withoutOwnTags(heading.text, ownTags);
	if (front === '') return null;

	let end = start;
	for (let n = start + 1; n < note.lines.length; n++) {
		if ((headingAt(note, n)?.level ?? Infinity) <= heading.level) break;
		if (!isBlank(note.lines[n])) end = n;
	}
	const id = findId(note, start, end, isCard);
	const back = withoutOwnTags(sectionText(note, start + 1, end).replace(DIVIDERS_AT_END, ''), ownTags);
	return {
		format: 'heading',
		front,
		back,
		emptyAnswer: back === '',
		blockId: id?.id ?? null,
		idLine: id?.line ?? null,
		misplacedId: id?.misplaced ?? false,
		startLine: start,
		endLine: end,
		hasAnswerBlock: true,
		tags: tagsIn([heading.text, ...(id?.tags ?? [])]),
	};
}

/**
 * Writes `id` for a heading card, in place of the ID it has, if any. A line of
 * its own keeps the ID out of the heading's name, which links to the heading
 * need. Cards further down must have theirs already.
 */
export function writeHeadingId(lines: string[], card: ParsedCard, id: string): void {
	const { startLine, idLine } = card;
	const heading = lines[startLine] ?? '';
	if (idLine === startLine) {
		lines[startLine] = `${splitBlockId(heading).text.trimEnd()} ^${id}`;
		return;
	}
	if (idLine !== null && !card.misplacedId) {
		lines[idLine] = `^${id}`;
		return;
	}
	if (idLine !== null) {
		const tags = takeIdLine(lines, idLine, card.blockId);
		if (tags.length > 0) lines[startLine] = [heading.trimEnd(), ...tags].join(' ');
	}
	lines.splice(startLine + 1, 0, `^${id}`, ...(isBlank(lines[startLine + 1]) ? [] : ['']));
}

/**
 * Takes the line with the ID `id` out, and returns the tags beside it. New IDs
 * can have moved it down from `from`. If a callout card was typed above it, it
 * became the ID of that card, which has a new one by now.
 */
function takeIdLine(lines: string[], from: number, id: string | null): string[] {
	for (let n = from; n < lines.length; n++) {
		const found = readIdLine(lines[n] ?? '');
		if (found?.id !== id) continue;
		// Of the blank lines around it, one is enough.
		lines.splice(n, isBlank(lines[n - 1]) && isBlank(lines[n + 1]) ? 2 : 1);
		return found.tags;
	}
	return [];
}
