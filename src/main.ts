import { Plugin } from 'obsidian';
import { CardIndex } from './cards/cardIndex';
import { registerCommands } from './commands';
import { cardsInDecks } from './decks/deckCards';
import { VaultIndexer } from './indexing/vaultIndexer';
import { ReviewScheduler } from './scheduling/reviewScheduler';
import { mergeSettings, SpacedRecallSettings } from './settings';
import { getDeviceId } from './storage/deviceId';
import { ReviewStore } from './storage/reviewStore';
import { openReview, REVIEW_ICON, REVIEW_VIEW_TYPE, ReviewView } from './ui/reviewView';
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
		const pluginDir = this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`;
		this.reviews = new ReviewStore(this.app.vault.adapter, pluginDir, deviceId);
		this.scheduler = new ReviewScheduler(this.reviews, () => this.settings, cardsInDecks(index, () => this.settings));
		await this.scheduler.configure();
		this.whenReady = new Promise((resolve) => {
			this.app.workspace.onLayoutReady(() => {
				void Promise.all([this.indexer.whenIndexed, this.loadReviews()]).then(() => resolve());
			});
		});
		this.registerInterval(window.setInterval(() => void this.refreshReviews(), LOG_CHECK_INTERVAL_MS));

		this.registerView(REVIEW_VIEW_TYPE, (leaf) => new ReviewView(leaf, this));
		this.addRibbonIcon(REVIEW_ICON, 'Review cards', () => void openReview(this));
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
		this.updateReviewPanes();
	}

	/** A sync tool brought in settings that were changed on another device. */
	async onExternalSettingsChange(): Promise<void> {
		Object.assign(this.settings, mergeSettings(await this.loadData()));
		await this.scheduler.configure();
		await this.indexer.whenIndexed;
		await this.indexer.indexAll();
		this.updateReviewPanes();
	}

	/** Shows changed settings in the review panes that are open. */
	private updateReviewPanes(): void {
		for (const { view } of this.app.workspace.getLeavesOfType(REVIEW_VIEW_TYPE)) {
			if (view instanceof ReviewView) view.catchUp(true);
		}
	}

	private async loadReviews(): Promise<void> {
		try {
			await this.reviews.load();
		} catch (error) {
			console.error('Spaced Recall: could not load review logs', error);
		}
	}

	/** Reads review logs that changed, such as another device's. */
	async refreshReviews(): Promise<void> {
		try {
			await this.reviews.refresh();
		} catch (error) {
			console.error('Spaced Recall: could not read review logs', error);
		}
	}
}
