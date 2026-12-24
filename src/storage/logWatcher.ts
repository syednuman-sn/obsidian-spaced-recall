import { App, Component, debounce, Notice, TAbstractFile } from 'obsidian';
import { logDevice } from './logFiles';
import type { ReviewStore } from './reviewStore';

/** How often to look for changes that Obsidian did not notice. */
const CHECK_INTERVAL_MS = 60_000;

/** How long the logs must be left alone first, since a sync tool can change several of them. */
const SETTLE_MS = 2000;

/**
 * Keeps the review history in step with the log files. Sync tools bring in
 * those of other devices at any time, and the user can move and delete them
 * like any other file.
 */
export class LogWatcher extends Component {
	private readonly checkSoon = debounce(() => void this.check(), SETTLE_MS, true);

	constructor(
		private readonly app: App,
		private readonly store: ReviewStore,
	) {
		super();
	}

	/** Reads the logs and starts to follow them. Call it once the vault is loaded. */
	async start(): Promise<void> {
		await this.attempt(async () => {
			await this.store.load();
			this.warnIfMissing();
		});
		const { vault } = this.app;
		const onChange = (file: TAbstractFile) => {
			if (logDevice(file.path) !== null) this.checkSoon();
		};
		this.registerEvent(vault.on('create', onChange));
		this.registerEvent(vault.on('modify', onChange));
		this.registerEvent(vault.on('delete', onChange));
		this.registerInterval(window.setInterval(() => void this.check(), CHECK_INTERVAL_MS));
	}

	/** Reads the logs again if any of them changed. */
	async check(): Promise<void> {
		await this.attempt(async () => {
			if (await this.store.refresh()) this.warnIfMissing();
		});
	}

	private async attempt(task: () => Promise<void>): Promise<void> {
		try {
			await task();
		} catch (error) {
			console.error('Spaced Recall: could not read review logs', error);
		}
	}

	private warnIfMissing(): void {
		const { missing } = this.store;
		if (missing === 0) return;
		const entries = missing === 1 ? '1 entry' : `${missing} entries`;
		new Notice(`Spaced Recall: ${entries} of your review history went missing, so some cards may look new. If you deleted the history folder, restore it from the trash.`, 0);
	}
}
