import { Component, ItemView, Scope, ViewStateResult, WorkspaceLeaf } from 'obsidian';
import type SpacedRecallPlugin from '../main';
import type { PracticeCard } from '../practice/practiceCards';
import { PracticeSession } from '../practice/practiceSession';
import { keyAction, ReviewAction } from '../review/keys';
import { EVERYTHING, readScope } from '../review/scope';
import { renderAnswer, renderLabels, renderQuestion } from './cardBody';
import { addKeyButton } from './keyButton';
import { openCard } from './openCard';
import { DASHBOARD_ICON, openDashboard, PRACTICE_ICON, PRACTICE_VIEW_TYPE } from './openView';
import { renderPracticeDone } from './practiceDone';
import { PracticeSelection, PracticeSetup } from './practiceSetup';
import { renderTimer } from './practiceTimer';

/**
 * The practice pane: choose cards, answer them, and see how it went. Nothing
 * of that is saved. What to ask is up to `PracticeSession`.
 */
export class PracticeView extends ItemView {
	navigation = false;
	icon = PRACTICE_ICON;
	private readonly session: PracticeSession;
	private readonly selection: PracticeSelection = { scope: { ...EVERYTHING }, leftOut: new Set() };
	private ready = false;
	private contextShown = false;
	/** The first screen, while it is shown. */
	private setup: PracticeSetup | null = null;
	/** Owns what is on screen until the next render. */
	private rendered: Component | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: SpacedRecallPlugin,
	) {
		super(leaf);
		this.session = new PracticeSession(plugin.indexer.index);
		this.scope = new Scope(this.app.scope);
		this.scope.register(null, null, (evt) => this.onKey(evt));
	}

	getViewType(): string {
		return PRACTICE_VIEW_TYPE;
	}

	getDisplayText(): string {
		return 'Practice';
	}

	async onOpen(): Promise<void> {
		this.contentEl.addClass('spaced-recall-practice');
		this.contentEl.createDiv({ cls: 'spaced-recall-done', text: 'Loading cards…' });
		this.addAction(DASHBOARD_ICON, 'Open dashboard', () => void openDashboard(this.plugin));
		this.register(this.plugin.indexer.onUpdate(() => this.catchUp()));
		this.register(this.plugin.reviews.onUpdate(() => this.catchUp()));
		this.register(this.plugin.settingsListeners.add(() => this.catchUp()));
		this.registerEvent(
			this.app.workspace.on('active-leaf-change', (leaf) => {
				if (leaf === this.leaf) void this.comeBack();
			}),
		);
		// Not awaited: at startup this waits for the layout, which waits for this view.
		void this.start();
	}

	/** Goes to the first screen with the cards that `state` names, if any. */
	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		await super.setState(state, result);
		const scope = readScope(state);
		if (!scope) return;
		this.selection.scope = scope;
		if (this.ready) this.choose();
	}

	private async start(): Promise<void> {
		await this.plugin.whenReady;
		await this.plugin.indexer.writePendingIds();
		this.ready = true;
		this.render();
	}

	/** The user returned to this tab, perhaps after adding cards. */
	private async comeBack(): Promise<void> {
		if (!this.ready) return;
		await this.plugin.indexer.writePendingIds();
		this.catchUp();
	}

	/** Takes in changed notes, reviews and settings. */
	private catchUp(): void {
		if (!this.ready) return;
		if (this.setup) {
			this.setup.refresh();
			return;
		}
		const key = this.session.current?.key;
		if (!this.session.refresh()) return;
		if (this.session.current?.key !== key) this.contextShown = false;
		this.render();
	}

	private onKey(evt: KeyboardEvent): false | undefined {
		// On the first screen, keys are for its fields.
		if (!this.ready || this.setup) return undefined;
		// Leave Enter and Space to a button reached with Tab.
		const onButton = evt.targetNode?.instanceOf(HTMLButtonElement) ?? false;
		if (onButton && (evt.key === 'Enter' || evt.key === ' ')) return undefined;
		const { current, revealed } = this.session;
		const action = keyAction(evt, { asking: current !== null, revealed, buttons: 2 });
		if (!action || action.type === 'deck' || action.type === 'filter') return undefined;
		this.act(action);
		return false;
	}

	private act(action: ReviewAction): void {
		const { session } = this;
		switch (action.type) {
			case 'reveal':
				session.reveal();
				this.render();
				break;
			case 'context':
				this.contextShown = !this.contextShown;
				this.render();
				break;
			case 'edit':
				if (session.current) void openCard(this.app, session.current.card, this.plugin.settings);
				break;
			case 'grade':
				if (session.answer(action.rating !== 1)) this.showNext();
				break;
			case 'undo':
				if (session.goBack()) this.showNext();
				break;
		}
	}

	private begin(keys: string[]): void {
		const { practiceTimer, practiceSeconds } = this.plugin.settings;
		this.session.start(keys, practiceTimer ? practiceSeconds * 1000 : null);
		this.showNext();
	}

	private choose(): void {
		this.session.clear();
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
		this.setup = null;
		this.contentEl.empty();
		const { session } = this;
		if (session.current) {
			this.renderCard(session.current, rendered);
		} else if (session.answered > 0) {
			const then = (change: () => void) => () => {
				change();
				this.showNext();
			};
			renderPracticeDone(this.contentEl, rendered, session, {
				repeatMissed: then(() => session.repeatMissed()),
				startOver: then(() => session.startOver()),
				choose: () => this.choose(),
				goBack: () => this.act({ type: 'undo' }),
			});
		} else {
			session.clear();
			this.setup = rendered.addChild(new PracticeSetup(this.contentEl, this.plugin, this.selection, (keys) => this.begin(keys)));
			if (this.app.workspace.getActiveViewOfType(PracticeView) === this) this.setup.focus();
		}
	}

	private renderCard(current: PracticeCard, owner: Component): void {
		const { contentEl, plugin, session } = this;
		const top = contentEl.createDiv({ cls: 'spaced-recall-toolbar' });
		owner.registerDomEvent(top.createEl('button', { text: 'End practice' }), 'click', () => {
			session.end();
			this.showNext();
		});
		const { position, total } = session.progress;
		top.createSpan({ cls: 'spaced-recall-counts', text: `${position} of ${total}` });
		renderLabels(contentEl.createDiv({ cls: 'spaced-recall-header' }), plugin, current);

		const body = contentEl.createDiv({ cls: 'spaced-recall-body' });
		renderQuestion(body, owner, plugin, current, this.contextShown);
		if (session.timeLeft !== null) renderTimer(body, owner, session, () => this.render());
		if (session.revealed) renderAnswer(body, owner, plugin, current);

		const footer = contentEl.createDiv({ cls: 'spaced-recall-footer' });
		const main = footer.createDiv({ cls: 'spaced-recall-buttons' });
		if (session.revealed) {
			this.actionButton(main, owner, 'Missed it', '1', { type: 'grade', rating: 1 }).addClass('spaced-recall-grade-1');
			this.actionButton(main, owner, 'Got it', '2', { type: 'grade', rating: 3 }).addClass('spaced-recall-grade-3');
		} else {
			this.actionButton(main, owner, 'Show answer', 'Space', { type: 'reveal' }).addClass('mod-cta');
		}
		const extra = footer.createDiv({ cls: 'spaced-recall-buttons spaced-recall-extra' });
		this.actionButton(extra, owner, this.contextShown ? 'Hide context' : 'Show context', 'C', { type: 'context' });
		this.actionButton(extra, owner, 'Open in note', 'E', { type: 'edit' });
		this.actionButton(extra, owner, 'Undo', 'U', { type: 'undo' }).disabled = session.answered === 0;
	}

	private actionButton(parent: HTMLElement, owner: Component, label: string, key: string, action: ReviewAction): HTMLButtonElement {
		return addKeyButton(parent, owner, label, key, () => this.act(action));
	}
}
