import type { Component } from 'obsidian';

/** Adds a button that also shows the key for it. `owner` cleans it up. */
export function addKeyButton(parent: HTMLElement, owner: Component, label: string, key: string, onClick: () => void): HTMLButtonElement {
	const button = parent.createEl('button');
	button.createSpan({ text: label });
	button.createEl('kbd', { cls: 'spaced-recall-key', text: key });
	owner.registerDomEvent(button, 'click', onClick);
	return button;
}
