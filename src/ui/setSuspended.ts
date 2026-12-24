import { Notice } from 'obsidian';
import type SpacedRecallPlugin from '../main';

/** Suspends a card or brings it back. Returns whether that worked, and tells the user if not. */
export async function setSuspended(plugin: SpacedRecallPlugin, key: string, suspended: boolean): Promise<boolean> {
	try {
		await plugin.scheduler.setSuspended(key, suspended);
		return true;
	} catch (error) {
		console.error('Spaced Recall: could not save a change', error);
		new Notice(suspended ? 'Could not suspend this card. Try again.' : 'Could not bring back this card. Try again.');
		return false;
	}
}
