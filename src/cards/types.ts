/** The ways a card can be written in a note. */
export type CardFormat = 'basic' | 'reversed' | 'callout' | 'heading' | 'note';

/** Which way round a card is asked. Only reversed cards have a reverse side. */
export type CardSide = 'forward' | 'reverse';

/**
 * A card as written in a note, before it has a block ID. One source line of a
 * reversed card yields one ParsedCard; `expandSides` turns it into two
 * reviewable cards.
 */
export interface ParsedCard {
	format: CardFormat;
	/** Question text, trimmed. */
	front: string;
	/** Answer text, trimmed. Empty when the answer has not been written yet. */
	back: string;
	/** True when the answer is blank: the card is kept so it can be answered at first review. */
	emptyAnswer: boolean;
	/** The block ID already in the source (without `^`), or null if none yet. */
	blockId: string | null;
	/** The line that the ID is on, 0-based. Null without an ID, and for a whole note, which has it in front matter. */
	idLine: number | null;
	/** True when Obsidian does not take the ID for this card's, such as with a tag after it. Writing IDs puts it right. */
	misplacedId: boolean;
	/** First line of the card in the note, 0-based. */
	startLine: number;
	/** Last line of the card in the note, 0-based and inclusive. Includes the ID line if any. */
	endLine: number;
	/**
	 * For callout cards: false when the question has no answer callout after
	 * it, so the review pane can create one when the answer is filled in.
	 */
	hasAnswerBlock: boolean;
	/** Tags written on the card itself (inline `#tag`), without `#`. */
	tags: string[];
}

/** A deck that a card is in. */
export interface DeckRef {
	/** The deck's path as written, such as `DBMS/Joins`. */
	name: string;
	/** Keys of this deck and the decks above it, nearest first: `['dbms/joins', 'dbms']`. Settings are saved by key. */
	keys: string[];
}

/** A card the index knows about, tied to its note. */
export interface IndexedCard extends ParsedCard {
	/** Vault path of the note. */
	path: string;
	/** When the note was last changed, in milliseconds since the epoch. */
	editedAt: number;
	/** The decks it is in, always at least one. */
	decks: DeckRef[];
	/** Only needed for a while, such as until an exam. Set by a tag on the card or its note. */
	temporary: boolean;
}

/**
 * One reviewable side of a card, as the scheduler sees it. Review state is
 * keyed by `key` only: the block ID, plus a suffix for the reverse side.
 */
export interface CardSideRef {
	key: string;
	blockId: string;
	side: CardSide;
}
