import type { Component } from 'obsidian';
import type SpacedRecallPlugin from '../main';
import { intervalLabel } from '../review/intervalLabel';
import type { ReviewSession } from '../review/session';
import { pausedText, waitingText } from '../review/sessionText';
import { DAY_MS } from '../scheduling/days';
import { plural } from '../utils/plural';
import { addKeyButton } from './keyButton';
import { renderMissingIds } from './missingIds';
import { openDashboard, openPractice } from './openView';

interface DoneActions {
	/** Starts on the cards that are left. */
	goOn: () => void;
	undo: () => void;
}

/** Shown when no card is left for now. `owner` cleans up its buttons. */
export function renderDone(parent: HTMLElement, owner: Component, plugin: SpacedRecallPlugin, session: ReviewSession, { goOn, undo }: DoneActions): void {
	const { reviewed } = session;
	const el = parent.createDiv({ cls: 'spaced-recall-done' });
	el.createEl('h3', { text: reviewed > 0 ? 'All done for now' : 'Nothing to review' });
	if (reviewed > 0) el.createEl('p', { text: `You did ${plural(reviewed, 'review')}.` });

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

	const extra = el.createDiv({ cls: 'spaced-recall-buttons spaced-recall-extra' });
	if (session.canUndo) addKeyButton(extra, owner, 'Undo last grade', 'U', undo);
	owner.registerDomEvent(extra.createEl('button', { text: 'Practice' }), 'click', () => void openPractice(plugin, session.scope));
	owner.registerDomEvent(extra.createEl('button', { text: 'Open dashboard' }), 'click', () => void openDashboard(plugin));
}
