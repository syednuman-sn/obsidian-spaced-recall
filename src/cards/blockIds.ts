import { readIdLine, splitBlockId } from './cardMarks';
import { HEADING_ID_PREFIX, writeHeadingId } from './headingCards';
import { parseCards, ParserOptions, splitLines } from './parser';
import { CardSideRef, ParsedCard } from './types';

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** A random six-character ID in the style Obsidian uses for block links. */
export function randomBlockId(random: () => number = Math.random): string {
	let id = '';
	for (let i = 0; i < 6; i++) id += ID_CHARS[Math.floor(random() * ID_CHARS.length)] ?? 'a';
	return id;
}

/** Makes an ID that `isTaken` does not know about, starting with `prefix` if one is given. */
export function uniqueBlockId(isTaken: (id: string) => boolean, random: () => number = Math.random, prefix = ''): string {
	for (;;) {
		const id = prefix + randomBlockId(random);
		if (!isTaken(id)) return id;
	}
}

/** Review state is keyed by block ID; the reverse side of a reversed card gets a suffix. */
export function sideKey(blockId: string, side: CardSideRef['side']): string {
	return side === 'reverse' ? `${blockId}:rev` : blockId;
}

/** The inverse of `sideKey`. */
export function parseSideKey(key: string): CardSideRef {
	const reverse = key.endsWith(':rev');
	return { key, blockId: reverse ? key.slice(0, -':rev'.length) : key, side: reverse ? 'reverse' : 'forward' };
}

/**
 * The reviewable sides of a card. Cards without an ID have none yet, and a
 * reversed card gets its reverse side once there is an answer to ask about.
 */
export function cardSides(card: Pick<ParsedCard, 'format' | 'blockId'> & { emptyAnswer?: boolean }): CardSideRef[] {
	if (!card.blockId) return [];
	const sides: CardSideRef[] = [{ key: sideKey(card.blockId, 'forward'), blockId: card.blockId, side: 'forward' }];
	if (card.format === 'reversed' && !card.emptyAnswer) {
		sides.push({ key: sideKey(card.blockId, 'reverse'), blockId: card.blockId, side: 'reverse' });
	}
	return sides;
}

export interface AssignOptions {
	/** True when another note already owns this ID, so a copy here must get a new one. */
	isTakenElsewhere: (id: string) => boolean;
	/** Source of randomness, for tests. */
	random?: () => number;
}

export interface AssignResult {
	text: string;
	/** New IDs, in source order. `replaced` is the duplicate ID that was swapped out, if any. */
	assigned: { line: number; id: string; replaced: string | null }[];
}

/**
 * Writes a block ID for every card that has none, and a fresh one for any card
 * whose ID is used earlier in the note or in another note. An ID with tags
 * typed beside it is put last again. Text that needs no change is returned as
 * it was.
 */
export function assignBlockIds(text: string, parser: ParserOptions, opts: AssignOptions): AssignResult {
	const cards = parseCards(text, parser);
	const eol = text.includes('\r\n') ? '\r\n' : '\n';
	const lines = splitLines(text);

	const inThisNote = new Set(cards.map((c) => c.blockId).filter((id): id is string => id !== null));
	// Every ^id in the note counts, not only card IDs, so a new ID never
	// collides with a block link the user made by hand.
	for (const m of text.matchAll(/\^([A-Za-z0-9-]+)/g)) if (m[1]) inThisNote.add(m[1]);
	const isTaken = (id: string) => inThisNote.has(id) || opts.isTakenElsewhere(id);

	const seen = new Set<string>();
	const jobs: { card: ParsedCard; id: string }[] = [];
	for (const card of cards) {
		if (card.blockId && !seen.has(card.blockId) && !opts.isTakenElsewhere(card.blockId)) {
			seen.add(card.blockId);
			if (card.misplacedId) jobs.push({ card, id: card.blockId });
			continue;
		}
		const id = uniqueBlockId(isTaken, opts.random, card.format === 'heading' ? HEADING_ID_PREFIX : '');
		inThisNote.add(id);
		jobs.push({ card, id });
	}
	if (jobs.length === 0) return { text, assigned: [] };

	// Edit from the bottom up so earlier line numbers stay valid.
	for (const { card, id } of [...jobs].reverse()) {
		if (card.format === 'heading') writeHeadingId(lines, card, id);
		else if (card.blockId) rewriteId(lines, card, id);
		else insertId(lines, card, id);
	}
	const added = jobs.filter(({ card, id }) => card.blockId !== id);
	return {
		text: lines.join(eol),
		assigned: added.map(({ card, id }) => ({ line: card.startLine, id, replaced: card.blockId })),
	};
}

function insertId(lines: string[], card: ParsedCard, id: string): void {
	if (card.format !== 'callout') {
		const line = lines[card.startLine] ?? '';
		lines[card.startLine] = `${line.trimEnd()} ^${id}`;
		return;
	}
	// Obsidian wants a callout's ID on its own line, with a blank line before and after.
	const after = card.endLine + 1;
	const insert = ['', `^${id}`];
	const following = lines[after];
	if (following !== undefined && following.trim() !== '') insert.push('');
	lines.splice(after, 0, ...insert);
}

/** Writes `id` in place of the card's current one, last in its line even if tags were typed after it. */
function rewriteId(lines: string[], card: ParsedCard, id: string): void {
	const line = lines[card.endLine] ?? '';
	const idLine = readIdLine(line);
	if (!idLine) {
		lines[card.endLine] = `${splitBlockId(line).text.trimEnd()} ^${id}`;
		return;
	}
	lines[card.endLine] = `^${id}`;
	// A callout's ID has to be alone on its line, so tags go up to the question.
	if (idLine.tags.length > 0) lines[card.startLine] = [(lines[card.startLine] ?? '').trimEnd(), ...idLine.tags].join(' ');
}
