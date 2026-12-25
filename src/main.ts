import { Plugin } from 'obsidian';
import { CardIndex } from './cards/cardIndex';
import { registerCommands } from './commands';
import { cardsInDecks } from './decks/deckCards';
import { VaultIndexer } from './indexing/vaultIndexer';
import { ReviewScheduler } from './scheduling/reviewScheduler';
import { mergeSettings, SpacedRecallSettings } from './settings';
import { getDeviceId } from './storage/deviceId';
import { LogWatcher } from './storage/logWatcher';
import { ReviewStore } from './storage/reviewStore';
import { DashboardView } from './ui/dashboardView';
import { DASHBOARD_ICON, DASHBOARD_VIEW_TYPE, openDashboard, openReview, PRACTICE_VIEW_TYPE, REVIEW_ICON, REVIEW_VIEW_TYPE } from './ui/openView';
import { PracticeView } from './ui/practiceView';
import { ReviewView } from './ui/reviewView';
import { SpacedRecallSettingTab } from './ui/settingsTab';
import { Listeners } from './utils/listeners';

/**
 * Plugin entry point. Keep this file to lifecycle wiring only: features live
 * in their own modules and register through the `register*` helpers so that
 * everything is cleaned up when the plugin is disabled.
 */
export default class SpacedRecallPlugin extends Plugin {
	settings!: SpacedRecallSettings;
	/** Called after settings change, for what is on screen. */
	readonly settingsListeners = new Listeners();
	indexer!: VaultIndexer;
	reviews!: ReviewStore;
	logs!: LogWatcher;
	scheduler!: ReviewScheduler;
	/** Resolves once the notes are indexed and the review logs are read. Until then every card looks new. */
	whenReady!: Promise<void>;

	async onload(): Promise<void> {
		await this.loadSettings();

		const index = new CardIndex();
		this.indexer = this.addChild(new VaultIndexer(this.app, index, () => this.settings));

		const deviceId = getDeviceId(
			(key) => this.app.loadLocalStorage(key) as unknown,
			(key, value) => this.app.saveLocalStorage(key, value),
		);
		const { vault } = this.app;
		const pluginDir = this.manifest.dir ?? `${vault.configDir}/plugins/${this.manifest.id}`;
		this.reviews = new ReviewStore(vault.adapter, () => vault.getFiles().map((file) => file.path), pluginDir, deviceId);
		this.logs = this.addChild(new LogWatcher(this.app, this.reviews));
		this.scheduler = new ReviewScheduler(this.reviews, () => this.settings, cardsInDecks(index, () => this.settings));
		await this.scheduler.configure();
		this.whenReady = new Promise((resolve) => {
			this.app.workspace.onLayoutReady(() => {
				void Promise.all([this.indexer.whenIndexed, this.logs.start()]).then(() => resolve());
			});
		});

		this.registerView(REVIEW_VIEW_TYPE, (leaf) => new ReviewView(leaf, this));
		this.registerView(PRACTICE_VIEW_TYPE, (leaf) => new PracticeView(leaf, this));
		this.registerView(DASHBOARD_VIEW_TYPE, (leaf) => new DashboardView(leaf, this));
		this.addRibbonIcon(REVIEW_ICON, 'Review cards', () => void openReview(this));
		this.addRibbonIcon(DASHBOARD_ICON, 'Open review dashboard', () => void openDashboard(this));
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
		this.settingsListeners.notify();
	}

	/** A sync tool brought in settings that were changed on another device. */
	async onExternalSettingsChange(): Promise<void> {
		Object.assign(this.settings, mergeSettings(await this.loadData()));
		await this.scheduler.configure();
		await this.indexer.whenIndexed;
		await this.indexer.indexAll();
		this.settingsListeners.notify();
	}
}
