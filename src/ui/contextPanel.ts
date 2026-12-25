import { Component, setIcon } from 'obsidian';
import { parserOptions } from '../cards/noteCards';
import { findCard } from '../cards/parser';
import type { IndexedCard } from '../cards/types';
import type SpacedRecallPlugin from '../main';
import { cardContext } from '../review/cardContext';
import { renderMarkdown } from './markdown';

/** Shows where in its note a card is: the headings above it, and the text before and after. */
export async function renderContext(el: HTMLElement, owner: Component, plugin: SpacedRecallPlugin, card: IndexedCard): Promise<void> {
	const { app, settings } = plugin;
	const pathEl = el.createDiv({ cls: 'spaced-recall-path', text: card.path.replace(/\.md$/, '').split('/').join(' / ') });
	const file = app.vault.getFileByPath(card.path);
	const text = file ? await app.vault.cachedRead(file) : '';
	const options = parserOptions(settings);
	const found = findCard(text, card, options);
	// The next card may be on screen by now.
	if (!found || !el.isConnected) return;
	const { headings, before, after } = cardContext(text, found, options.ownTags);
	for (const heading of headings) {
		setIcon(pathEl.createSpan({ cls: 'spaced-recall-separator' }), 'chevron-right');
		pathEl.createSpan({ text: heading });
	}
	if (before) renderMarkdown(app, owner, before, el.createDiv(), card.path);
	if (before || after) el.createDiv({ cls: 'spaced-recall-here', text: 'This card' });
	if (after) renderMarkdown(app, owner, after, el.createDiv(), card.path);
}
