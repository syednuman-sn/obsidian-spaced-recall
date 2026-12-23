import { Plugin } from 'obsidian';
import { CardIndex } from './cards/cardIndex';
import { registerCommands } from './commands';
import { VaultIndexer } from './indexing/vaultIndexer';
import { ReviewScheduler } from './scheduling/reviewScheduler';
import { mergeSettings, SpacedRecallSettings } from './settings';
import { getDeviceId } from './storage/deviceId';
import { ReviewStore } from './storage/reviewStore';
import { SpacedRecallSettingTab } from './ui/settingsTab';

/** How often to look for review logs synced in from other devices. */
const LOG_CHECK_INTERVAL_MS = 60_000;

/**
 * Plugin entry point. Keep this file to lifecycle wiring only: features live
 * in their own modules and register through the `register*` helpers so that
 * everything is cleaned up when the plugin is disabled.
 */
export default class SpacedRecallPlugin extends Plugin {
	settings!: SpacedRecallSettings;
	indexer!: VaultIndexer;
	reviews!: ReviewStore;
	scheduler!: ReviewScheduler;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.indexer = this.addChild(new VaultIndexer(this.app, new CardIndex(), () => this.settings));

		const deviceId = getDeviceId(
			(key) => this.app.loadLocalStorage(key) as unknown,
			(key, value) => this.app.saveLocalStorage(key, value),
		);
		const pluginDir = this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`;
		this.reviews = new ReviewStore(this.app.vault.adapter, pluginDir, deviceId);
		this.scheduler = new ReviewScheduler(
			this.reviews,
			() => this.settings,
			() => this.indexer.index.sideKeys(),
		);
		await this.scheduler.configure();
		this.app.workspace.onLayoutReady(() => void this.loadReviews());
		this.registerInterval(window.setInterval(() => void this.refreshReviews(), LOG_CHECK_INTERVAL_MS));

		registerCommands(this);
		this.addSettingTab(new SpacedRecallSettingTab(this.app, this));
	}

	onunload(): void {
		// Everything is registered via register*/add* helpers, which Obsidian
		// cleans up automatically.
	}

	async loadSettings(): Promise<void> {
		this.settings = mergeSettings(await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		await this.scheduler.configure();
	}

	private async loadReviews(): Promise<void> {
		try {
			await this.reviews.load();
		} catch (error) {
			console.error('Spaced Recall: could not load review logs', error);
		}
	}

	private async refreshReviews(): Promise<void> {
		try {
			await this.reviews.refresh();
		} catch (error) {
			console.error('Spaced Recall: could not read review logs', error);
		}
	}
}
