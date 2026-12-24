import { inlineTags, readIdLine, splitBlockId, withoutOwnTags } from './cardMarks';
import { ParsedCard } from './types';

/** Settings the parser needs. Callout type names and tags are compared case-insensitively. */
export interface ParserOptions {
	questionCalloutTypes: string[];
	answerCalloutTypes: string[];
	/** Tags that tell the plugin what to do with a card. They are left out of its question and answer. */
	ownTags: string[];
}

/** A top-level callout header: `> [!type]- Title`. Nested callouts (`> >`) are ignored. */
const CALLOUT_HEADER = /^>\s*\[!([^\]\s]+)\]([+-]?)[ \t]*(.*)$/;
/** List markers, task boxes and heading marks before an inline card's front. */
const LEADING_MARKER = /^(?:#{1,6}\s+|(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?)/;

export function splitLines(text: string): string[] {
	return text.split(/\r?\n/);
}

/**
 * Marks the lines where cards cannot appear: front matter, fenced code,
 * display math and `%%` comment blocks.
 */
export function maskedLines(lines: string[]): boolean[] {
	const masked = new Array<boolean>(lines.length).fill(false);
	let i = 0;
	if (lines[0]?.trim() === '---') {
		const end = lines.findIndex((l, n) => n > 0 && (l.trim() === '---' || l.trim() === '...'));
		if (end > 0) {
			for (; i <= end; i++) masked[i] = true;
		}
	}
	let fence: string | null = null;
	let inMath = false;
	let inComment = false;
	for (; i < lines.length; i++) {
		const line = lines[i] ?? '';
		const trimmed = line.trim();
		if (fence !== null) {
			masked[i] = true;
			if (trimmed.startsWith(fence) && trimmed.replace(/[`~]/g, '') === '') fence = null;
			continue;
		}
		if (inMath) {
			masked[i] = true;
			if (trimmed.endsWith('$$')) inMath = false;
			continue;
		}
		if (inComment) {
			masked[i] = true;
			if (trimmed.includes('%%')) inComment = false;
			continue;
		}
		const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
		if (fenceMatch?.[1]) {
			fence = fenceMatch[1];
			masked[i] = true;
			continue;
		}
		if (trimmed.startsWith('$$')) {
			masked[i] = true;
			inMath = !(trimmed.length > 2 && trimmed.endsWith('$$'));
			continue;
		}
		if (trimmed.startsWith('%%')) {
			masked[i] = true;
			inComment = !(trimmed.length > 2 && trimmed.slice(2).includes('%%'));
			continue;
		}
	}
	return masked;
}

/** Replaces inline code, inline math and `%%comments%%` with filler of the same length. */
function blankInlineSpans(line: string): string {
	return line.replace(/(`+)[^`]*?\1|\$[^$\n]+\$|%%.*?%%/g, (m) => '\u0000'.repeat(m.length));
}

/** The tags in the parts of a card, leaving out code and math. */
function tagsIn(parts: string[]): string[] {
	return [...new Set(parts.flatMap((part) => inlineTags(blankInlineSpans(part))))];
}

/** Parses one line as a `front;;back` or `front;;;back` card, or returns null. */
export function parseInlineLine(line: string, lineNo: number, ownTags: string[]): ParsedCard | null {
	const trimmedStart = line.trimStart();
	if (trimmedStart.startsWith('>') || trimmedStart.startsWith('|')) return null;
	const blanked = blankInlineSpans(line);
	const at = blanked.indexOf(';;');
	if (at < 0) return null;
	let run = 2;
	while (blanked[at + run] === ';') run++;
	if (run > 3) return null;

	const { text, id, tagsAfterId } = splitBlockId(line);
	const frontText = line.slice(0, at);
	const backText = text.slice(at + run);
	const front = withoutOwnTags(frontText.trimStart().replace(LEADING_MARKER, ''), ownTags);
	if (front === '') return null;
	const back = withoutOwnTags(backText, ownTags);
	return {
		format: run === 3 ? 'reversed' : 'basic',
		front,
		back,
		emptyAnswer: back === '',
		blockId: id,
		misplacedId: tagsAfterId,
		startLine: lineNo,
		endLine: lineNo,
		hasAnswerBlock: true,
		tags: tagsIn([frontText, backText]),
	};
}

interface CalloutBlock {
	type: string;
	/** Title text after the `[!type]` marker. */
	title: string;
	/** Body lines with the `>` prefix removed. */
	body: string[];
	start: number;
	end: number;
}

function readCallout(lines: string[], start: number): CalloutBlock | null {
	const header = CALLOUT_HEADER.exec(lines[start] ?? '');
	if (!header) return null;
	const body: string[] = [];
	let end = start;
	for (let i = start + 1; i < lines.length; i++) {
		const line = lines[i] ?? '';
		if (!line.startsWith('>')) break;
		body.push(line.replace(/^>\s?/, ''));
		end = i;
	}
	return { type: (header[1] ?? '').toLowerCase(), title: header[3] ?? '', body, start, end };
}

/**
 * Finds the ID of a card that ends with the callout `last`, and takes it out of
 * the callout's text. It can be on the last line (`> text ^id`) or, as Obsidian
 * recommends for callouts, on its own line below.
 */
function takeCalloutId(lines: string[], last: CalloutBlock): { id: string | null; endLine: number; tags: string[]; misplaced: boolean } {
	const inBody = last.body.length > 0;
	const lastLine = (inBody ? last.body[last.body.length - 1] : last.title) ?? '';
	// The space in front stands for the `>` that is gone, so the ID can be all there is.
	const { text, id, tagsAfterId } = splitBlockId(` ${lastLine}`);
	if (id) {
		if (inBody) last.body[last.body.length - 1] = text.slice(1);
		else last.title = text.slice(1);
		return { id, endLine: last.end, tags: [], misplaced: tagsAfterId };
	}
	let n = last.end + 1;
	if ((lines[n] ?? '').trim() === '' && readIdLine(lines[n + 1] ?? '')) n++;
	const idLine = readIdLine(lines[n] ?? '');
	if (!idLine) return { id: null, endLine: last.end, tags: [], misplaced: false };
	return { id: idLine.id, endLine: n, tags: idLine.tags, misplaced: idLine.tags.length > 0 };
}

/**
 * Parses a question callout at `start` and the answer callout that follows it.
 * Returns the card and the last line it covers, or null if `start` is not a
 * question callout.
 */
function parseCalloutCard(
	lines: string[],
	start: number,
	opts: { question: Set<string>; answer: Set<string>; ownTags: string[] },
): ParsedCard | null {
	const q = readCallout(lines, start);
	if (!q || !opts.question.has(q.type)) return null;

	let next = q.end + 1;
	while (next < lines.length && (lines[next] ?? '').trim() === '') next++;
	const candidate = next < lines.length ? readCallout(lines, next) : null;
	const a = candidate && opts.answer.has(candidate.type) ? candidate : null;
	const id = takeCalloutId(lines, a ?? q);

	const front = withoutOwnTags([withoutOwnTags(q.title, opts.ownTags), ...q.body].join('\n'), opts.ownTags);
	// The answer callout's title is usually a label such as "Answer"; it is
	// only used as the answer when the body is empty.
	let back = '';
	if (a) {
		back = withoutOwnTags(a.body.join('\n'), opts.ownTags);
		if (back === '') back = withoutOwnTags(a.title, opts.ownTags);
	}
	return {
		format: 'callout',
		front,
		back,
		emptyAnswer: back === '',
		blockId: id.id,
		misplacedId: id.misplaced,
		startLine: start,
		endLine: id.endLine,
		hasAnswerBlock: a !== null,
		tags: tagsIn([q.title, ...q.body, ...(a ? [a.title, ...a.body] : []), ...id.tags]),
	};
}

/** Finds every inline and callout card in a note. Whole-note cards are handled by `parseNoteCard`. */
export function parseCards(text: string, options: ParserOptions): ParsedCard[] {
	const lines = splitLines(text);
	const masked = maskedLines(lines);
	const callouts = {
		question: new Set(options.questionCalloutTypes.map((t) => t.trim().toLowerCase()).filter(Boolean)),
		answer: new Set(options.answerCalloutTypes.map((t) => t.trim().toLowerCase()).filter(Boolean)),
		ownTags: options.ownTags,
	};
	const cards: ParsedCard[] = [];
	for (let i = 0; i < lines.length; i++) {
		if (masked[i]) continue;
		const line = lines[i] ?? '';
		if (line.startsWith('>')) {
			const card = parseCalloutCard(lines, i, callouts);
			if (card) {
				cards.push(card);
				i = card.endLine;
				continue;
			}
			// Skip the rest of a callout or quote that is not a card.
			while (i + 1 < lines.length && (lines[i + 1] ?? '').startsWith('>')) i++;
			continue;
		}
		const card = parseInlineLine(line, i, options.ownTags);
		if (card) cards.push(card);
	}
	return cards;
}

/** Returns the body of a note without its front matter. */
export function noteBody(text: string): { body: string; bodyStartLine: number } {
	const lines = splitLines(text);
	if (lines[0]?.trim() === '---') {
		const end = lines.findIndex((l, n) => n > 0 && (l.trim() === '---' || l.trim() === '...'));
		if (end > 0) return { body: lines.slice(end + 1).join('\n'), bodyStartLine: end + 1 };
	}
	return { body: text, bodyStartLine: 0 };
}

/**
 * Makes a whole-note card: the note's title is the front and its body the
 * back. Its ID lives in front matter, since a note has no single block.
 */
export function parseNoteCard(text: string, title: string, noteId: string | null, ownTags: string[]): ParsedCard {
	const { body, bodyStartLine } = noteBody(text);
	const back = withoutOwnTags(body, ownTags);
	return {
		format: 'note',
		front: title,
		back,
		emptyAnswer: back === '',
		blockId: noteId,
		misplacedId: false,
		startLine: bodyStartLine,
		endLine: Math.max(bodyStartLine, splitLines(text).length - 1),
		hasAnswerBlock: true,
		tags: [],
	};
}

/** Finds `card` again in newer text of its note, by its ID. */
export function findCard(text: string, card: ParsedCard, options: ParserOptions): ParsedCard | null {
	if (card.format === 'note') return parseNoteCard(text, card.front, card.blockId, options.ownTags);
	return parseCards(text, options).find((c) => c.blockId === card.blockId) ?? null;
}
