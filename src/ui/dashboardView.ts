import { Component, debounce, ItemView, WorkspaceLeaf } from 'obsidian';
import { Overview, overview } from '../dashboard/overview';
import type SpacedRecallPlugin from '../main';
import { renderLeeches, renderSuspended } from './cardList';
import { renderDecks, renderStages, renderStats, renderToday } from './dashboardSections';
import { DASHBOARD_ICON, DASHBOARD_VIEW_TYPE } from './openView';

/** How long to wait for more changes, since one edit can bring several. */
const SETTLE_MS = 300;

/** How often to look for cards that have come due. */
const CHECK_INTERVAL_MS = 60_000;

/** The dashboard: what there is to do, how reviews are going, and which cards need attention. */
export class DashboardView extends ItemView {
	navigation = false;
	icon = DASHBOARD_ICON;
	private isReady = false;
	/** What is on screen, so that it is drawn again only if there is a difference. */
	private drawn = '';
	private rendered: Component | null = null;
	private readonly suspendedList = { isOpen: false };
	private readonly updateSoon = debounce(() => this.update(), SETTLE_MS, true);

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: SpacedRecallPlugin,
	) {
		super(leaf);
	}

	getViewType(): string {
		return DASHBOARD_VIEW_TYPE;
	}

	getDisplayText(): string {
		return 'Review dashboard';
	}

	async onOpen(): Promise<void> {
		const { contentEl, plugin, updateSoon } = this;
		contentEl.addClass('spaced-recall-dashboard');
		contentEl.createDiv({ cls: 'spaced-recall-done', text: 'Loading cards…' });
		this.register(plugin.indexer.onUpdate(updateSoon));
		this.register(plugin.reviews.onUpdate(updateSoon));
		this.register(plugin.settingsListeners.add(updateSoon));
		this.registerInterval(window.setInterval(updateSoon, CHECK_INTERVAL_MS));
		// Not awaited: at startup this waits for the layout, which waits for this view.
		void plugin.whenReady.then(() => {
			this.isReady = true;
			this.update();
		});
	}

	/** Also called when the tab comes to the front. */
	onResize(): void {
		this.updateSoon();
	}

	private update(): void {
		// A tab in the background waits until it is shown.
		if (!this.isReady || !this.contentEl.isShown()) return;
		const { indexer, scheduler, reviews, settings } = this.plugin;
		const data = overview({ index: indexer.index, scheduler, store: reviews, settings }, Date.now());
		const next = JSON.stringify(data);
		if (next === this.drawn) return;
		this.drawn = next;
		this.draw(data);
	}

	private draw(data: Overview): void {
		const { contentEl, plugin } = this;
		const { scrollTop } = contentEl;
		if (this.rendered) this.removeChild(this.rendered);
		const owner = this.addChild(new Component());
		this.rendered = owner;
		contentEl.empty();
		renderToday(contentEl, owner, plugin, data);
		renderDecks(contentEl, owner, plugin, data);
		renderStats(contentEl, data);
		renderStages(contentEl, data);
		renderLeeches(contentEl, owner, plugin, data);
		renderSuspended(contentEl, owner, plugin, data, this.suspendedList);
		contentEl.scrollTop = scrollTop;
	}
}
