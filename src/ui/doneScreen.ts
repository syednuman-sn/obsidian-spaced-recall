import type { Component } from 'obsidian';
import type SpacedRecallPlugin from '../main';
import { intervalLabel } from '../review/intervalLabel';
import type { ReviewSession } from '../review/session';
import { pausedText, waitingText } from '../review/sessionText';
import { DAY_MS } from '../scheduling/days';

/** Shown when no card is left for now. `owner` cleans up its buttons, and `goOn` starts on the cards that are left. */
export function renderDone(parent: HTMLElement, owner: Component, plugin: SpacedRecallPlugin, session: ReviewSession, goOn: () => void): void {
	const { reviewed } = session;
	const el = parent.createDiv({ cls: 'spaced-recall-done' });
	el.createEl('h3', { text: reviewed > 0 ? 'All done for now' : 'Nothing to review' });
	if (reviewed > 0) el.createEl('p', { text: `You did ${reviewed} review${reviewed === 1 ? '' : 's'}.` });

	const next = session.nextDueAt();
	if (next !== null) el.createEl('p', { text: `The next card you are learning comes back in ${intervalLabel((next - Date.now()) / DAY_MS)}.` });

	const rest = session.rest();
	const waiting = rest.overLimit + rest.notDue;
	if (waiting > 0) {
		el.createEl('p', { text: waitingText(rest) });
		const button = el.createEl('button', { cls: 'mod-cta', text: waiting === 1 ? 'Review it now' : 'Review them now' });
		owner.registerDomEvent(button, 'click', goOn);
	}
	if (rest.paused > 0) el.createEl('p', { text: pausedText(rest.paused, plugin.settings.temporaryTag) });
	renderMissingIds(el, owner, plugin);
}

/** Cards need an ID before they can come up, so say so if some have none. */
function renderMissingIds(el: HTMLElement, owner: Component, plugin: SpacedRecallPlugin): void {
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
