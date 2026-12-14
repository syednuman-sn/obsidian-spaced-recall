import { Plugin } from 'obsidian';
import { mergeSettings, SpacedRecallSettings } from './settings';

/**
 * Plugin entry point. Keep this file to lifecycle wiring only: features live
 * in their own modules and register through the `register*` helpers so that
 * everything is cleaned up when the plugin is disabled.
 */
export default class SpacedRecallPlugin extends Plugin {
	settings!: SpacedRecallSettings;

	async onload(): Promise<void> {
		await this.loadSettings();
	}

	onunload(): void {
		// Everything is registered via register*/add* helpers, which Obsidian
		// cleans up automatically. Nothing else to release yet.
	}

	async loadSettings(): Promise<void> {
		this.settings = mergeSettings(await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}
