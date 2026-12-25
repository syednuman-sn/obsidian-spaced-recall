import { Component, Menu, setIcon } from 'obsidian';
import { deckLabel, listDecks } from '../decks/deckList';
import { isDeckOn } from '../decks/deckRules';
import type SpacedRecallPlugin from '../main';
import type { CardFilter, ReviewScope } from '../review/scope';

/** The name of each filter. The one for temporary cards is left out while no tag is set for them. */
export function filterLabels(temporaryTag: string): [CardFilter, string][] {
	const labels: [CardFilter, string][] = [['all', 'All cards']];
	if (temporaryTag !== '') labels.push(['temporary', `Only #${temporaryTag} cards`]);
	labels.push(['edited', 'Notes edited today'], ['failed', 'Failed in the last 7 days']);
	return labels;
}

/** The top row of the review pane: which cards the session is about, with menus to change that. */
export class ReviewToolbar extends Component {
	private readonly el: HTMLElement;
	private readonly deckButton: HTMLButtonElement;
	private readonly filterButton: HTMLButtonElement;
	private readonly countsEl: HTMLElement;

	constructor(
		parent: HTMLElement,
		private readonly plugin: SpacedRecallPlugin,
		private readonly scope: ReviewScope,
		private readonly choose: (scope: ReviewScope) => void,
	) {
		super();
		this.el = parent.createDiv({ cls: 'spaced-recall-toolbar' });
		const filter = filterLabels(plugin.settings.temporaryTag).find(([id]) => id === scope.filter);
		this.deckButton = this.addButton('Deck', this.deckName(), 'D');
		this.filterButton = this.addButton('Cards', filter?.[1] ?? 'Only temporary cards', 'F');
		this.countsEl = this.el.createSpan({ cls: 'spaced-recall-counts' });
	}

	onload(): void {
		this.registerDomEvent(this.deckButton, 'click', () => this.showDecks());
		this.registerDomEvent(this.filterButton, 'click', () => this.showFilters());
	}

	/** Shows how many cards are left. */
	setCounts(text: string): void {
		this.countsEl.setText(text);
	}

	showDecks(): void {
		const menu = new Menu();
		this.addChoice(menu, 'All decks', { ...this.scope, deck: null });
		menu.addSeparator();
		for (const row of this.decks()) {
			const isOn = isDeckOn(row, this.plugin.settings.decks);
			this.addChoice(menu, deckLabel(row) + (isOn ? '' : ' (off)'), { ...this.scope, deck: row.key }, !isOn);
		}
		this.openBelow(menu, this.deckButton);
	}

	showFilters(): void {
		const menu = new Menu();
		for (const [filter, label] of filterLabels(this.plugin.settings.temporaryTag)) this.addChoice(menu, label, { ...this.scope, filter });
		this.openBelow(menu, this.filterButton);
	}

	private decks() {
		return listDecks(this.plugin.indexer.index.allCards());
	}

	private deckName(): string {
		const { deck } = this.scope;
		if (deck === null) return 'All decks';
		const row = this.decks().find(({ key }) => key === deck);
		return deckLabel(row ?? { name: deck });
	}

	private addChoice(menu: Menu, title: string, scope: ReviewScope, isDisabled = false): void {
		const isCurrent = scope.deck === this.scope.deck && scope.filter === this.scope.filter;
		menu.addItem((item) =>
			item
				.setTitle(title)
				.setChecked(isCurrent)
				.setDisabled(isDisabled)
				.onClick(() => this.choose(scope)),
		);
	}

	/**
	 * Obsidian lets the Escape that closes a menu through to the workspace,
	 * which then leaves the review pane for the last note. So that key stops here.
	 */
	private openBelow(menu: Menu, button: HTMLElement): void {
		const { win, doc } = button;
		const guard = this.plugin.addChild(new Component());
		const onKey = (evt: KeyboardEvent) => {
			if (evt.key === 'Escape') evt.preventDefault();
		};
		guard.registerDomEvent(win, 'keydown', onKey, true);
		// Not at once: the menu closes before the key gets to the guard.
		menu.onHide(() => win.setTimeout(() => this.plugin.removeChild(guard)));

		const { left, bottom } = button.getBoundingClientRect();
		menu.showAtPosition({ x: left, y: bottom }, doc);
	}

	private addButton(name: string, value: string, key: string): HTMLButtonElement {
		const button = this.el.createEl('button', { attr: { 'aria-label': `${name}: ${value}`, 'aria-haspopup': 'menu' } });
		button.createSpan({ text: value });
		setIcon(button.createSpan({ cls: 'spaced-recall-chevron' }), 'chevron-down');
		button.createEl('kbd', { cls: 'spaced-recall-key', text: key });
		return button;
	}
}
