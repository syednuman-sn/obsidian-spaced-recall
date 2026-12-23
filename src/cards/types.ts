/** The ways a card can be written in a note. */
export type CardFormat = 'basic' | 'reversed' | 'callout' | 'note';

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

/** A card the index knows about, tied to its note. */
export interface IndexedCard extends ParsedCard {
	/** Vault path of the note. */
	path: string;
	/** Tags on the note plus tags on the card, without `#`. */
	allTags: string[];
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
