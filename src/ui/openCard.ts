import { App, MarkdownView, Notice, WorkspaceLeaf } from 'obsidian';
import { parserOptions } from '../cards/noteCards';
import { findCard } from '../cards/parser';
import type { IndexedCard } from '../cards/types';
import { editTarget } from '../review/editTarget';
import type { SpacedRecallSettings } from '../settings';

/** The tab that already shows a note, if any. Works for tabs Obsidian has not loaded yet. */
function leafShowing(app: App, path: string): WorkspaceLeaf | undefined {
	return app.workspace.getLeavesOfType('markdown').find((leaf) => leaf.getViewState().state?.file === path);
}

/** Opens a card's note for editing, with the cursor on the card or where its missing answer goes. */
export async function openCard(app: App, card: IndexedCard, settings: SpacedRecallSettings): Promise<void> {
	const file = app.vault.getFileByPath(card.path);
	if (!file) {
		new Notice('Could not find the note for this card.');
		return;
	}
	const leaf = leafShowing(app, card.path) ?? app.workspace.getLeaf('tab');
	await leaf.openFile(file, { active: true, state: { mode: 'source' } });
	await app.workspace.revealLeaf(leaf);
	if (!(leaf.view instanceof MarkdownView)) return;

	// The note may hold edits the index has not seen yet, so find the card again.
	const { editor } = leaf.view;
	const text = editor.getValue();
	const found = findCard(text, card, parserOptions(settings));
	if (!found) return;
	const { cursor, edit } = editTarget(text, found, settings.answerCalloutTypes[0] ?? 'answer');
	if (edit) editor.replaceRange(edit.text, edit.from, edit.to);
	editor.setCursor(cursor);
	editor.scrollIntoView({ from: cursor, to: cursor }, true);
	editor.focus();
}
