import type { Component } from 'obsidian';
import { NO_DECK } from '../cards/decks';
import type { CardSide, IndexedCard } from '../cards/types';
import type SpacedRecallPlugin from '../main';
import { cardText } from '../review/cardText';
import { renderContext } from './contextPanel';
import { renderMarkdown } from './markdown';

/** One side of a card. The review pane and the practice pane show it in the same way. */
interface ShownCard {
	card: IndexedCard;
	side: CardSide;
}

/** Shows where a card belongs and which way round it is asked. */
export function renderLabels(header: HTMLElement, plugin: SpacedRecallPlugin, { card, side }: ShownCard): void {
	for (const { name } of card.decks) if (name !== NO_DECK) header.createSpan({ text: name });
	if (card.temporary) header.createSpan({ text: `#${plugin.settings.temporaryTag}` });
	if (card.format === 'reversed') header.createSpan({ text: side === 'reverse' ? 'Back to front' : 'Front to back' });
}

/** Shows the question, below its context if that is asked for. */
export function renderQuestion(body: HTMLElement, owner: Component, plugin: SpacedRecallPlugin, { card, side }: ShownCard, contextShown: boolean): void {
	if (contextShown) void renderContext(body.createDiv({ cls: 'spaced-recall-context' }), owner, plugin, card);
	const { question, plainQuestion } = cardText(card, side);
	const el = body.createDiv({ cls: 'spaced-recall-question' });
	if (plainQuestion) el.setText(question);
	else renderMarkdown(plugin.app, owner, question, el, card.path);
}

export function renderAnswer(body: HTMLElement, owner: Component, plugin: SpacedRecallPlugin, { card, side }: ShownCard): void {
	renderMarkdown(plugin.app, owner, cardText(card, side).answer, body.createDiv({ cls: 'spaced-recall-answer' }), card.path);
}
