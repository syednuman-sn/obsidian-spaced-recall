import { SpacedRecallSettings } from '../settings';
import { decksOf, isTagUnder } from './decks';
import { looksLikeHeading } from './headingCards';
import { parseCards, parseNoteCard, ParserOptions, splitLines } from './parser';
import { IndexedCard } from './types';

/** Front matter key that holds a whole-note card's ID. */
export const NOTE_ID_KEY = 'sr-id';

export function parserOptions(settings: SpacedRecallSettings): ParserOptions {
	return {
		questionCalloutTypes: settings.questionCalloutTypes,
		answerCalloutTypes: settings.answerCalloutTypes,
		cardTag: settings.noteCardTag,
		ownTags: [settings.deckTagPrefix, settings.noteCardTag, settings.temporaryTag],
	};
}

export interface NoteTag {
	/** With or without `#`. */
	tag: string;
	/** The line it is on, 0-based, or null for a tag in front matter. */
	line: number | null;
}

/** What the indexer knows about a note besides its text. */
export interface NoteInfo {
	path: string;
	/** The note's name without extension: the front of a whole-note card. */
	title: string;
	/** Every tag in the note, those on cards included. */
	tags: NoteTag[];
	/** The note's front matter, if any. */
	frontmatter: Record<string, unknown> | null;
	/** When the note was last changed, in milliseconds since the epoch. */
	editedAt: number;
}

export function noteIdFrom(frontmatter: Record<string, unknown> | null): string | null {
	const value = frontmatter?.[NOTE_ID_KEY];
	if (typeof value === 'string' && /^[A-Za-z0-9-]+$/.test(value)) return value;
	return null;
}

/**
 * All cards in one note, with their decks. A tag on a card is about that card.
 * A tag anywhere else in the note is about all of its cards. The section of a
 * heading card can hold other cards, so only the heading and its ID line count
 * as the card.
 */
export function indexNote(text: string, note: NoteInfo, settings: SpacedRecallSettings): IndexedCard[] {
	const options = parserOptions(settings);
	const cards = parseCards(text, options);
	const isOnCard = (line: number) =>
		cards.some((card) => (card.format === 'heading' ? line === card.startLine || line === card.idLine : line >= card.startLine && line <= card.endLine));
	// A card tag on a heading is about its section, so it never makes the note a card.
	const lines = splitLines(text);
	const isForSection = ({ tag, line }: NoteTag) => isTagUnder(tag, settings.noteCardTag) && looksLikeHeading(lines[line ?? -1] ?? '');
	const noteTags = note.tags.filter((found) => found.line === null || !(isOnCard(found.line) || isForSection(found))).map(({ tag }) => tag);
	if (noteTags.some((tag) => isTagUnder(tag, settings.noteCardTag))) {
		cards.unshift(parseNoteCard(text, note.title, noteIdFrom(note.frontmatter), options.ownTags));
	}
	return cards.map((card) => {
		const tags = [...noteTags, ...card.tags];
		return {
			...card,
			path: note.path,
			editedAt: note.editedAt,
			decks: decksOf({ format: card.format, path: note.path, tags }, settings),
			temporary: tags.some((tag) => isTagUnder(tag, settings.temporaryTag)),
		};
	});
}
