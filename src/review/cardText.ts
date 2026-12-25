import type { CardSide, IndexedCard, ParsedCard } from '../cards/types';

export interface CardText {
	question: string;
	answer: string;
	/** A note's title is shown as it is. Everything else is Markdown. */
	plainQuestion: boolean;
}

/** The place in a line for a backslash, if its start would make it a list, a quote or a heading. */
const BLOCK_START = /^(\d+(?=[.)]\s)|(?=[-*+]\s|#+\s|>))/;

/** What to ask and what to answer for one side of a card. */
export function cardText(card: Pick<ParsedCard, 'format' | 'front' | 'back'>, side: CardSide): CardText {
	const [question, answer] = side === 'reverse' ? [card.back, card.front] : [card.front, card.back];
	// The `2.` of a heading such as `### 2. Keys` is only text there, and has to stay that.
	if (card.format === 'heading') return { question: question.replace(BLOCK_START, '$1\\'), answer, plainQuestion: false };
	return { question, answer, plainQuestion: card.format === 'note' };
}

/** Whether both cards would look the same on screen. */
export function looksSame(a: IndexedCard, b: IndexedCard): boolean {
	const deckNames = (card: IndexedCard) => card.decks.map(({ name }) => name).join('\n');
	const fields = ['front', 'back', 'path', 'format', 'temporary'] as const;
	return fields.every((field) => a[field] === b[field]) && deckNames(a) === deckNames(b);
}
