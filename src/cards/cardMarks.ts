import { isTagUnder } from './decks';

/** Block IDs and tags: what stands around a card's text without being part of it. */

/** Obsidian tags need at least one character that is not a digit. */
const TAG_NAME = '[\\p{L}\\p{N}_/-]*[\\p{L}_/-][\\p{L}\\p{N}_/-]*';
const TAG = new RegExp(`(?:^|\\s)#(${TAG_NAME})`, 'gu');
const TAGS_AT_START = new RegExp(`^(?:#${TAG_NAME}(?:\\s+|$))+`, 'u');
const TAGS_AT_END = new RegExp(`(?:(?:^|\\s+)#${TAG_NAME})+$`, 'u');

/** A block ID at the end of a line, such as `text ^ab12cd`, and any tags typed after it. */
const TRAILING_ID = /\s\^([A-Za-z0-9-]+)((?:\s+#\S+)*)\s*$/;
/** A line that is only a block ID, such as `^ab12cd`, and any tags typed beside it. */
const ID_LINE = /^((?:#\S+\s+)*)\^([A-Za-z0-9-]+)((?:\s+#\S+)*)\s*$/;

/** Replaces inline code, inline math and `%%comments%%` with filler of the same length. */
export function blankInlineSpans(line: string): string {
	return line.replace(/(`+)[^`]*?\1|\$[^$\n]+\$|%%.*?%%/g, (m) => '\u0000'.repeat(m.length));
}

/** The tags in the parts of a card, without `#`. Leaves out code and math. */
export function tagsIn(parts: string[]): string[] {
	const tags = parts.flatMap((part) => [...blankInlineSpans(part).matchAll(TAG)].map((m) => m[1] ?? ''));
	return [...new Set(tags)];
}

/**
 * Takes the block ID off the end of a line. Obsidian only knows an ID in the
 * very last place, but it is easy to type a tag after it. Such an ID still
 * counts, or the card would lose its review history.
 */
export function splitBlockId(line: string): { text: string; id: string | null; tagsAfterId: boolean } {
	const m = TRAILING_ID.exec(line);
	if (!m?.[1]) return { text: line, id: null, tagsAfterId: false };
	const tags = m[2] ?? '';
	return { text: line.slice(0, m.index) + tags, id: m[1], tagsAfterId: tags !== '' };
}

/** Reads a line that holds only a block ID, and perhaps tags. */
export function readIdLine(line: string): { id: string; tags: string[] } | null {
	const m = ID_LINE.exec(line);
	if (!m?.[2]) return null;
	return { id: m[2], tags: `${m[1] ?? ''}${m[3] ?? ''}`.split(/\s+/).filter((tag) => tag !== '') };
}

/**
 * Takes the plugin's own tags off both ends of a text. There they tell the
 * plugin what to do with the card. In the middle of a sentence they stay.
 */
export function withoutOwnTags(text: string, ownTags: string[]): string {
	const isOwn = (tag: string) => ownTags.some((own) => isTagUnder(tag, own));
	const keepOthers = (tags: string) => tags.replace(/[^\S\n]*#\S+/g, (tag) => (isOwn(tag.trim()) ? '' : tag));
	return text.trim().replace(TAGS_AT_END, keepOthers).replace(TAGS_AT_START, keepOthers).trim();
}
