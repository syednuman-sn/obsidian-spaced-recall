import type { Component } from 'obsidian';
import type SpacedRecallPlugin from '../main';

/** Cards need an ID before they can come up, so say so if some have none. Also says how to start if there are no cards. */
export function renderMissingIds(el: HTMLElement, owner: Component, plugin: SpacedRecallPlugin): void {
	const stats = plugin.indexer.index.stats();
	if (stats.cards === 0) el.createEl('p', { text: 'Write a card in any note, such as "question;;answer".' });
	const needId = stats.missingIds + stats.duplicateIds;
	if (needId === 0) return;
	el.createEl('p', { text: needId === 1 ? '1 card needs an ID before you can review it.' : `${needId} cards need an ID before you can review them.` });
	const button = el.createEl('button', { text: 'Add card IDs' });
	owner.registerDomEvent(button, 'click', () => {
		button.disabled = true;
		void plugin.indexer.writeIdsEverywhere();
	});
}
