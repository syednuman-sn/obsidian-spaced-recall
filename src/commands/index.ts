import { Notice } from 'obsidian';
import type SpacedRecallPlugin from '../main';
import { openDashboard, openPractice, openReview } from '../ui/openView';
import { cardCountLines } from './cardCount';

/** Registers the plugin's commands. IDs are stable API: never rename them. */
export function registerCommands(plugin: SpacedRecallPlugin): void {
	plugin.addCommand({
		id: 'review-cards',
		name: 'Review cards',
		callback: () => void openReview(plugin),
	});

	plugin.addCommand({
		id: 'practice-cards',
		name: 'Practice cards',
		callback: () => void openPractice(plugin),
	});

	plugin.addCommand({
		id: 'open-dashboard',
		name: 'Open dashboard',
		callback: () => void openDashboard(plugin),
	});

	plugin.addCommand({
		id: 'add-card-ids-current-note',
		name: 'Add card IDs to current note',
		checkCallback: (checking) => {
			const file = plugin.app.workspace.getActiveFile();
			if (!file || file.extension !== 'md') return false;
			if (!checking) {
				void plugin.indexer.writeIds(file).then((n) => {
					new Notice(n === 0 ? 'Every card in this note already has an ID.' : `Added ${n} card ID${n === 1 ? '' : 's'}.`);
				});
			}
			return true;
		},
	});

	plugin.addCommand({
		id: 'add-card-ids-vault',
		name: 'Add card IDs to all notes',
		callback: async () => {
			const { notes, ids } = await plugin.indexer.writeIdsEverywhere();
			new Notice(ids === 0 ? 'Every card already has an ID.' : `Added ${ids} card IDs in ${notes} notes.`);
		},
	});

	plugin.addCommand({
		id: 'show-card-stats',
		name: 'Show card count',
		callback: () => {
			new Notice(cardCountLines(plugin.indexer.index.stats(), plugin.scheduler.summary()).join('\n'));
		},
	});

	plugin.addCommand({
		id: 'rebuild-review-history',
		name: 'Rebuild review history from logs',
		callback: async () => {
			await plugin.reviews.rebuild();
			plugin.scheduler.invalidate();
			const skipped = plugin.reviews.skippedLines;
			new Notice(skipped === 0 ? 'Review history rebuilt.' : `Review history rebuilt. ${skipped} unreadable log lines were skipped.`);
		},
	});
}
