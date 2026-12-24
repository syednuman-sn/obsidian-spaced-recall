import { Component, ItemView, MarkdownRenderer, Notice, Scope, setIcon, WorkspaceLeaf } from 'obsidian';
import { NO_DECK } from '../cards/decks';
import { parserOptions } from '../cards/noteCards';
import { findCard } from '../cards/parser';
import type SpacedRecallPlugin from '../main';
import { cardContext, CardContext } from '../review/cardContext';
import { cardText } from '../review/cardText';
import { intervalLabel } from '../review/intervalLabel';
import { keyAction, ReviewAction } from '../review/keys';
import type { ReviewScope } from '../review/scope';
import { ReviewSession, SessionCard } from '../review/session';
import { countsText } from '../review/sessionText';
import type { CardPhase } from '../scheduling/cardScheduler';
import { renderDone } from './doneScreen';
import { openCard } from './openCard';
import { ReviewToolbar } from './reviewToolbar';

export const REVIEW_VIEW_TYPE = 'spaced-recall-review';
export const REVIEW_ICON = 'brain';

/** How often an idle pane checks whether a card has come due. */
const IDLE_CHECK_MS = 15_000;

const PHASE_LABELS: Record<CardPhase, string> = {
	new: 'New',
	learning: 'Learning',
	review: 'Review',
	relearning: 'Relearning',
};

/** Opens the review pane, or goes to it if it is open already. */
export async function openReview(plugin: SpacedRecallPlugin): Promise<void> {
	const { workspace } = plugin.app;
	let leaf = workspace.getLeavesOfType(REVIEW_VIEW_TYPE)[0];
	if (!leaf) {
		leaf = workspace.getLeaf('tab');
		await leaf.setViewState({ type: REVIEW_VIEW_TYPE, active: true });
	}
	await workspace.revealLeaf(leaf);
	workspace.setActiveLeaf(leaf, { focus: true });
}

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
		this.registerDomEvent(this.contentEl, 'click', (evt) => this.onLinkClick(evt));
		this.register(this.plugin.indexer.onUpdate(() => this.catchUp()));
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

	async onClose(): Promise<void> {
		// Saves replaying the logs at the next start.
		if (this.hasReviewed) await this.plugin.reviews.saveCache();
	}

	private async start(): Promise<void> {
		await this.plugin.whenReady;
		await this.plugin.refreshReviews();
		await this.plugin.indexer.writePendingIds();
		this.ready = true;
		this.session.start();
		this.render();
	}

	/** The user returned to this tab, perhaps after adding cards or writing an answer. */
	private async comeBack(): Promise<void> {
		if (!this.ready) return;
		await this.plugin.indexer.writePendingIds();
		this.catchUp();
	}

	/** Takes in changed notes, and changed settings if `redraw` is true, since those can change any part of the pane. */
	catchUp(redraw = false): void {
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
				await this.grade(action);
				break;
		}
	}

	private async grade({ rating }: Extract<ReviewAction, { type: 'grade' }>): Promise<void> {
		try {
			if (!(await this.session.grade(rating))) return;
		} catch (error) {
			console.error('Spaced Recall: could not save a review', error);
			new Notice('Could not save this review. Try again.');
			return;
		}
		this.hasReviewed = true;
		this.showNext();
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
			this.renderCard(current);
		} else {
			renderDone(this.contentEl, rendered, this.plugin, this.session, () => {
				this.session.continueEarly();
				this.showNext();
			});
		}
	}

	private renderCard(current: SessionCard): void {
		const { card, side } = current;
		const { question, answer, plainQuestion } = cardText(card, side);

		const header = this.contentEl.createDiv({ cls: 'spaced-recall-header' });
		header.createSpan({ cls: 'spaced-recall-phase', text: PHASE_LABELS[current.phase] });
		for (const { name } of card.decks) if (name !== NO_DECK) header.createSpan({ text: name });
		if (card.temporary) header.createSpan({ text: `#${this.plugin.settings.temporaryTag}` });
		if (card.format === 'reversed') header.createSpan({ text: side === 'reverse' ? 'Back to front' : 'Front to back' });

		const body = this.contentEl.createDiv({ cls: 'spaced-recall-body' });
		if (this.contextShown) void this.renderContext(body.createDiv({ cls: 'spaced-recall-context' }), current);
		const questionEl = body.createDiv({ cls: 'spaced-recall-question' });
		if (plainQuestion) questionEl.setText(question);
		else this.renderMarkdown(question, questionEl, card.path);

		if (this.session.revealed) {
			const answerEl = body.createDiv({ cls: 'spaced-recall-answer' });
			if (card.emptyAnswer) this.renderNoAnswer(answerEl);
			else this.renderMarkdown(answer, answerEl, card.path);
		}
		this.renderFooter();
	}

	private renderNoAnswer(el: HTMLElement): void {
		el.createEl('p', { text: 'This card has no answer yet. Write it in the note, then come back and grade yourself.' });
		this.actionButton(el, 'Write the answer', 'E', { type: 'edit' }).addClass('mod-cta');
	}

	private renderFooter(): void {
		const footer = this.contentEl.createDiv({ cls: 'spaced-recall-footer' });
		const main = footer.createDiv({ cls: 'spaced-recall-buttons' });
		if (this.session.revealed) {
			this.session.choices().forEach((choice, i) => {
				const button = this.actionButton(main, choice.label, String(i + 1), { type: 'grade', rating: choice.rating });
				button.addClass(`spaced-recall-grade-${choice.rating}`);
				button.createDiv({ cls: 'spaced-recall-interval', text: intervalLabel(choice.intervalDays) });
			});
		} else {
			this.actionButton(main, 'Show answer', 'Space', { type: 'reveal' }).addClass('mod-cta');
		}
		const extra = footer.createDiv({ cls: 'spaced-recall-buttons spaced-recall-extra' });
		this.actionButton(extra, this.contextShown ? 'Hide context' : 'Show context', 'C', { type: 'context' });
		this.actionButton(extra, 'Open in note', 'E', { type: 'edit' });
	}

	private actionButton(parent: HTMLElement, label: string, key: string, action: ReviewAction): HTMLButtonElement {
		const button = parent.createEl('button');
		button.createSpan({ text: label });
		button.createEl('kbd', { cls: 'spaced-recall-key', text: key });
		this.rendered?.registerDomEvent(button, 'click', () => void this.act(action));
		return button;
	}

	private renderMarkdown(markdown: string, el: HTMLElement, path: string): void {
		if (!this.rendered) return;
		el.addClass('markdown-rendered');
		MarkdownRenderer.render(this.app, markdown, el, path, this.rendered).catch((error: unknown) => {
			console.error('Spaced Recall: could not render a card', error);
			el.setText(markdown);
		});
	}

	private async renderContext(el: HTMLElement, { card }: SessionCard): Promise<void> {
		const pathEl = el.createDiv({ cls: 'spaced-recall-path', text: card.path.replace(/\.md$/, '').split('/').join(' / ') });
		const file = this.app.vault.getFileByPath(card.path);
		const text = file ? await this.app.vault.cachedRead(file) : '';
		const found = findCard(text, card, parserOptions(this.plugin.settings));
		// The next card may be on screen by now.
		if (!found || !el.isConnected) return;
		const context: CardContext = cardContext(text, found);
		for (const heading of context.headings) {
			setIcon(pathEl.createSpan({ cls: 'spaced-recall-separator' }), 'chevron-right');
			pathEl.createSpan({ text: heading });
		}
		if (context.before) this.renderMarkdown(context.before, el.createDiv(), card.path);
		if (context.before || context.after) el.createDiv({ cls: 'spaced-recall-here', text: 'This card' });
		if (context.after) this.renderMarkdown(context.after, el.createDiv(), card.path);
	}

	/** Obsidian follows links only in its own views. */
	private onLinkClick(evt: MouseEvent): void {
		const link = (evt.target as HTMLElement).closest('a.internal-link');
		const href = link?.getAttribute('data-href') ?? link?.getAttribute('href');
		if (!href || evt.defaultPrevented) return;
		evt.preventDefault();
		void this.app.workspace.openLinkText(href, this.session.current?.card.path ?? '', 'tab');
	}
}
