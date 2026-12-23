import type { CardSide, ParsedCard } from '../cards/types';

export interface CardText {
	question: string;
	answer: string;
	/** A note's title is shown as it is. Everything else is Markdown. */
	plainQuestion: boolean;
}

/** What to ask and what to answer for one side of a card. */
export function cardText(card: Pick<ParsedCard, 'format' | 'front' | 'back'>, side: CardSide): CardText {
	const [question, answer] = side === 'reverse' ? [card.back, card.front] : [card.front, card.back];
	return { question, answer, plainQuestion: card.format === 'note' };
}
