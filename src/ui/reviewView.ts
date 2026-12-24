import { Component, ItemView, Menu, Notice, Scope, ViewStateResult, WorkspaceLeaf } from 'obsidian';
import { NO_DECK } from '../cards/decks';
import type SpacedRecallPlugin from '../main';
import { cardText } from '../review/cardText';
import { intervalLabel } from '../review/intervalLabel';
import { keyAction, ReviewAction } from '../review/keys';
import { readScope, ReviewScope } from '../review/scope';
import { ReviewSession, SessionCard } from '../review/session';
import { countsText } from '../review/sessionText';
import type { CardPhase } from '../scheduling/cardScheduler';
import { isLeech } from '../scheduling/progress';
import { renderContext } from './contextPanel';
import { renderDone } from './doneScreen';
import { addKeyButton } from './keyButton';
import { renderMarkdown } from './markdown';
import { openCard } from './openCard';
import { DASHBOARD_ICON, openDashboard, REVIEW_ICON, REVIEW_VIEW_TYPE } from './openView';
import { setSuspended } from './setSuspended';
import { ReviewToolbar } from './reviewToolbar';

/** How often an idle pane checks whether a card has come due. */
const IDLE_CHECK_MS = 15_000;

const PHASE_LABELS: Record<CardPhase, string> = {
	new: 'New',
	learning: 'Learning',
	review: 'Review',
	relearning: 'Relearning',
};

/** The review pane: asks one card at a time. What to ask and when is up to `ReviewSession`. */
export class ReviewView extends ItemView {
	navigation = false;
	icon = REVIEW_ICON;
	private readonly session: ReviewSession;
	private ready = false;
	private contextShown = false;
	/** True once a review was saved since the pane was opened. */
	private hasReviewed = false;
	/** Owns what is on screen, such as embeds in a card, until the next render. */
	private rendered: Component | null = null;
	private toolbar: ReviewToolbar | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: SpacedRecallPlugin,
	) {
		super(leaf);
		this.session = new ReviewSession(plugin.indexer.index, plugin.scheduler, () => plugin.settings);
		this.scope = new Scope(this.app.scope);
		this.scope.register(null, null, (evt) => this.onKey(evt));
	}

	getViewType(): string {
		return REVIEW_VIEW_TYPE;
	}

	getDisplayText(): string {
		return 'Review';
	}

	async onOpen(): Promise<void> {
		this.contentEl.addClass('spaced-recall-review');
		this.contentEl.createDiv({ cls: 'spaced-recall-done', text: 'Loading cards…' });
		this.addAction(DASHBOARD_ICON, 'Open dashboard', () => void openDashboard(this.plugin));
		this.register(this.plugin.indexer.onUpdate(() => this.catchUp()));
		this.register(this.plugin.reviews.onUpdate(() => this.catchUp()));
		this.register(this.plugin.settingsListeners.add(() => this.catchUp(true)));
		this.registerEvent(
			this.app.workspace.on('active-leaf-change', (leaf) => {
				if (leaf === this.leaf) void this.comeBack();
			}),
		);
		this.registerInterval(
			window.setInterval(() => {
				if (!this.session.current) this.catchUp();
			}, IDLE_CHECK_MS),
		);
		// Not awaited: at startup this waits for the layout, which waits for this view.
		void this.start();
	}

	/** Starts on other cards, if `state` names some. Not saved with the workspace, so that each start is about all cards. */
	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		await super.setState(state, result);
		const scope = readScope(state);
		if (!scope) return;
		const { current, scope: before } = this.session;
		const isUnderWay = current !== null && before.deck === scope.deck && before.filter === scope.filter;
		if (!this.ready) this.session.scope = scope;
		else if (!isUnderWay) this.choose(scope);
	}

	async onClose(): Promise<void> {
		// Saves replaying the logs at the next start.
		if (this.hasReviewed) await this.plugin.reviews.saveCache();
	}

	onPaneMenu(menu: Menu, source: string): void {
		super.onPaneMenu(menu, source);
		const key = this.session.current?.key;
		if (key === undefined) return;
		menu.addItem((item) =>
			item
				.setTitle('Suspend this card')
				.setIcon('pause')
				.onClick(() => void this.suspend(key)),
		);
	}

	private async start(): Promise<void> {
		await this.plugin.whenReady;
		await this.plugin.logs.check();
		await this.plugin.indexer.writePendingIds();
		this.ready = true;
		this.session.start(this.session.scope);
		this.render();
	}

	/** The user returned to this tab, perhaps after adding cards or writing an answer. */
	private async comeBack(): Promise<void> {
		if (!this.ready) return;
		await this.plugin.indexer.writePendingIds();
		this.catchUp();
	}

	/** Takes in changed notes, and changed settings if `redraw` is true, since those can change any part of the pane. */
	private catchUp(redraw = false): void {
		if (!this.ready) return;
		const key = this.session.current?.key;
		const changed = this.session.refresh();
		if (this.session.current?.key !== key) this.contextShown = false;
		// With no card, the counts and times on screen can be out of date too.
		if (redraw || changed || !this.session.current) this.render();
		else this.toolbar?.setCounts(countsText(this.session.counts()));
	}

	private onKey(evt: KeyboardEvent): false | undefined {
		if (!this.ready) return undefined;
		// Leave Enter and Space to a button reached with Tab.
		const onButton = evt.targetNode?.instanceOf(HTMLButtonElement) ?? false;
		if (onButton && (evt.key === 'Enter' || evt.key === ' ')) return undefined;
		const { current, revealed } = this.session;
		const action = keyAction(evt, { asking: current !== null, revealed, buttons: this.plugin.settings.gradingButtons });
		if (!action) return undefined;
		void this.act(action);
		return false;
	}

	private async act(action: ReviewAction): Promise<void> {
		const { current } = this.session;
		switch (action.type) {
			case 'deck':
				this.toolbar?.showDecks();
				break;
			case 'filter':
				this.toolbar?.showFilters();
				break;
			case 'reveal':
				this.session.reveal();
				this.render();
				break;
			case 'context':
				this.contextShown = !this.contextShown;
				this.render();
				break;
			case 'edit':
				if (current) await openCard(this.app, current.card, this.plugin.settings);
				break;
			case 'grade':
				await this.finish(this.session.grade(action.rating), 'Could not save this review. Try again.');
				break;
			case 'undo':
				await this.finish(this.session.undo(), 'Could not take back the last grade. Try again.');
				break;
		}
	}

	/** Shows the next card once a change is saved, or says what went wrong. */
	private async finish(change: Promise<boolean>, problem: string): Promise<void> {
		try {
			if (!(await change)) return;
		} catch (error) {
			console.error('Spaced Recall: could not save a review', error);
			new Notice(problem);
			return;
		}
		this.hasReviewed = true;
		this.showNext();
	}

	private async suspend(key: string): Promise<void> {
		if (await setSuspended(this.plugin, key, true)) new Notice('Card suspended. You can bring it back from the dashboard.');
	}

	private choose(scope: ReviewScope): void {
		this.session.start(scope);
		this.showNext();
	}

	private showNext(): void {
		this.contextShown = false;
		this.render();
	}

	private render(): void {
		if (this.rendered) this.removeChild(this.rendered);
		const rendered = this.addChild(new Component());
		this.rendered = rendered;
		this.contentEl.empty();
		const { current } = this.session;
		this.toolbar = rendered.addChild(new ReviewToolbar(this.contentEl, this.plugin, this.session.scope, (scope) => this.choose(scope)));
		if (current) {
			this.toolbar.setCounts(countsText(this.session.counts()));
			this.renderCard(current, rendered);
		} else {
			renderDone(this.contentEl, rendered, this.plugin, this.session, {
				goOn: () => {
					this.session.continueEarly();
					this.showNext();
				},
				undo: () => void this.act({ type: 'undo' }),
			});
		}
	}

	private renderCard(current: SessionCard, owner: Component): void {
		const { card, side } = current;
		const { question, answer, plainQuestion } = cardText(card, side);

		const header = this.contentEl.createDiv({ cls: 'spaced-recall-header' });
		header.createSpan({ cls: 'spaced-recall-phase', text: PHASE_LABELS[current.phase] });
		for (const { name } of card.decks) if (name !== NO_DECK) header.createSpan({ text: name });
		if (card.temporary) header.createSpan({ text: `#${this.plugin.settings.temporaryTag}` });
		if (card.format === 'reversed') header.createSpan({ text: side === 'reverse' ? 'Back to front' : 'Front to back' });
		const schedule = this.plugin.scheduler.get(current.key);
		if (isLeech(schedule, this.plugin.settings.leechThreshold)) {
			const tip = `Forgotten ${schedule.lapses} times. Try to rewrite it or split it up.`;
			header.createSpan({ cls: 'spaced-recall-leech', text: 'Often forgotten', attr: { 'aria-label': tip } });
		}

		const body = this.contentEl.createDiv({ cls: 'spaced-recall-body' });
		if (this.contextShown) void renderContext(body.createDiv({ cls: 'spaced-recall-context' }), owner, this.plugin, card);
		const questionEl = body.createDiv({ cls: 'spaced-recall-question' });
		if (plainQuestion) questionEl.setText(question);
		else renderMarkdown(this.app, owner, question, questionEl, card.path);

		if (this.session.revealed) {
			const answerEl = body.createDiv({ cls: 'spaced-recall-answer' });
			if (card.emptyAnswer) this.renderNoAnswer(answerEl, owner);
			else renderMarkdown(this.app, owner, answer, answerEl, card.path);
		}
		this.renderFooter(owner);
	}

	private renderNoAnswer(el: HTMLElement, owner: Component): void {
		el.createEl('p', { text: 'This card has no answer yet. Write it in the note, then come back and grade yourself.' });
		this.actionButton(el, owner, 'Write the answer', 'E', { type: 'edit' }).addClass('mod-cta');
	}

	private renderFooter(owner: Component): void {
		const footer = this.contentEl.createDiv({ cls: 'spaced-recall-footer' });
		const main = footer.createDiv({ cls: 'spaced-recall-buttons' });
		if (this.session.revealed) {
			this.session.choices().forEach((choice, i) => {
				const button = this.actionButton(main, owner, choice.label, String(i + 1), { type: 'grade', rating: choice.rating });
				button.addClass(`spaced-recall-grade-${choice.rating}`);
				button.createDiv({ cls: 'spaced-recall-interval', text: intervalLabel(choice.intervalDays) });
			});
		} else {
			this.actionButton(main, owner, 'Show answer', 'Space', { type: 'reveal' }).addClass('mod-cta');
		}
		const extra = footer.createDiv({ cls: 'spaced-recall-buttons spaced-recall-extra' });
		this.actionButton(extra, owner, this.contextShown ? 'Hide context' : 'Show context', 'C', { type: 'context' });
		this.actionButton(extra, owner, 'Open in note', 'E', { type: 'edit' });
		this.actionButton(extra, owner, 'Undo', 'U', { type: 'undo' }).disabled = !this.session.canUndo;
	}

	private actionButton(parent: HTMLElement, owner: Component, label: string, key: string, action: ReviewAction): HTMLButtonElement {
		return addKeyButton(parent, owner, label, key, () => void this.act(action));
	}
}
