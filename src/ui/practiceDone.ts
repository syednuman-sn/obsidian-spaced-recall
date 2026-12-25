import type { Component } from 'obsidian';
import type { PracticeSession } from '../practice/practiceSession';
import { repeatText, resultText } from '../practice/practiceText';
import { addKeyButton } from './keyButton';

interface PracticeDoneActions {
	repeatMissed: () => void;
	startOver: () => void;
	/** Goes back to the first screen. */
	choose: () => void;
	goBack: () => void;
}

/** The last screen of the practice pane: how it went, and what to do next. `owner` cleans up its buttons. */
export function renderPracticeDone(parent: HTMLElement, owner: Component, session: PracticeSession, actions: PracticeDoneActions): void {
	const el = parent.createDiv({ cls: 'spaced-recall-done' });
	el.createEl('h3', { text: resultText(session.knew, session.answered) });
	const missed = session.missed.length;
	if (missed > 0) {
		const button = el.createEl('button', { cls: 'mod-cta', text: repeatText(missed) });
		owner.registerDomEvent(button, 'click', actions.repeatMissed);
	}
	const extra = el.createDiv({ cls: 'spaced-recall-buttons spaced-recall-extra' });
	addKeyButton(extra, owner, session.isCutShort ? 'Go on' : 'Undo last answer', 'U', actions.goBack);
	owner.registerDomEvent(extra.createEl('button', { text: 'Start over' }), 'click', actions.startOver);
	owner.registerDomEvent(extra.createEl('button', { text: 'Choose other cards' }), 'click', actions.choose);
}
