import { Component, Setting } from 'obsidian';
import { parseSideKey } from '../cards/blockIds';
import type { ListedCard, Overview } from '../dashboard/overview';
import type SpacedRecallPlugin from '../main';
import { plural } from '../utils/plural';
import { renderMarkdown } from './markdown';
import { openCard } from './openCard';
import { setSuspended } from './setSuspended';

/** The most cards to list at once. */
const MAX_CARDS = 50;

/** The cards that the user keeps forgetting, to rewrite or suspend them. */
export function renderLeeches(parent: HTMLElement, owner: Component, plugin: SpacedRecallPlugin, { leeches }: Overview): void {
	if (leeches.length === 0) return;
	parent.createEl('h3', { text: 'Cards you keep forgetting' });
	parent.createEl('p', {
		cls: 'spaced-recall-note',
		text: 'Try to rewrite these or split them up. If you suspend one, it no longer comes up until you bring it back.',
	});
	addCards(parent, owner, plugin, leeches, 'Suspend', ({ lapses }) => `forgotten ${lapses === 1 ? 'once' : `${lapses} times`}`);
}

/** The suspended cards, to bring them back. `list` remembers whether the user has opened it. */
export function renderSuspended(parent: HTMLElement, owner: Component, plugin: SpacedRecallPlugin, { suspended }: Overview, list: { isOpen: boolean }): void {
	if (suspended.length === 0) return;
	const details = parent.createEl('details', { cls: 'spaced-recall-suspended' });
	details.createEl('summary', { text: plural(suspended.length, 'suspended card') });
	const cards = details.createDiv();
	const update = () => {
		list.isOpen = details.open;
		if (details.open && cards.childElementCount === 0) addCards(cards, owner, plugin, suspended, 'Bring back');
	};
	owner.registerDomEvent(details, 'toggle', update);
	details.open = list.isOpen;
	update();
}

function addCards(parent: HTMLElement, owner: Component, plugin: SpacedRecallPlugin, cards: ListedCard[], action: 'Suspend' | 'Bring back', about?: (card: ListedCard) => string): void {
	const list = parent.createDiv({ cls: 'spaced-recall-cards' });
	for (const card of cards.slice(0, MAX_CARDS)) {
		const note = card.path.slice(card.path.lastIndexOf('/') + 1).replace(/\.md$/, '');
		const setting = new Setting(list)
			.setDesc(about ? `${note}, ${about(card)}` : note)
			.addButton((button) =>
				button.setButtonText('Open in note').onClick(() => {
					const found = plugin.indexer.index.get(parseSideKey(card.key).blockId);
					if (found) void openCard(plugin.app, found, plugin.settings);
				}),
			)
			.addButton((button) =>
				button.setButtonText(action).onClick(async () => {
					button.setDisabled(true);
					if (!(await setSuspended(plugin, card.key, action === 'Suspend'))) button.setDisabled(false);
				}),
			);
		if (card.isPlain) setting.nameEl.setText(card.question);
		else renderMarkdown(plugin.app, owner, card.question, setting.nameEl, card.path);
	}
	if (cards.length > MAX_CARDS) list.createEl('p', { cls: 'spaced-recall-note', text: `And ${cards.length - MAX_CARDS} more.` });
}
