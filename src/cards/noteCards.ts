import { SpacedRecallSettings } from '../settings';
import { normalizeTag } from './decks';
import { parseCards, parseNoteCard, ParserOptions } from './parser';
import { IndexedCard } from './types';

/** Front matter key that holds a whole-note card's ID. */
export const NOTE_ID_KEY = 'sr-id';

export function parserOptions(settings: SpacedRecallSettings): ParserOptions {
	return {
		questionCalloutTypes: settings.questionCalloutTypes,
		answerCalloutTypes: settings.answerCalloutTypes,
	};
}

/** What the indexer knows about a note besides its text. */
export interface NoteInfo {
	path: string;
	/** The note's name without extension: the front of a whole-note card. */
	title: string;
	/** Tags from front matter and the body, with or without `#`. */
	tags: string[];
	/** The note's front matter, if any. */
	frontmatter: Record<string, unknown> | null;
}

export function isNoteCard(tags: string[], settings: SpacedRecallSettings): boolean {
	const want = normalizeTag(settings.noteCardTag);
	return want !== '' && tags.some((t) => normalizeTag(t) === want);
}

export function noteIdFrom(frontmatter: Record<string, unknown> | null): string | null {
	const value = frontmatter?.[NOTE_ID_KEY];
	if (typeof value === 'string' && /^[A-Za-z0-9-]+$/.test(value)) return value;
	return null;
}

/** All cards in one note, tagged with the note's tags. */
export function indexNote(text: string, note: NoteInfo, settings: SpacedRecallSettings): IndexedCard[] {
	const noteTags = note.tags.map(normalizeTag);
	const cards = parseCards(text, parserOptions(settings));
	if (isNoteCard(note.tags, settings)) {
		cards.unshift(parseNoteCard(text, note.title, noteIdFrom(note.frontmatter)));
	}
	return cards.map((card) => ({
		...card,
		path: note.path,
		allTags: [...new Set([...noteTags, ...card.tags.map(normalizeTag)])],
	}));
}
