import { Component, DropdownComponent, Setting } from 'obsidian';
import { folderOf } from '../cards/decks';
import { deckLabel, listDecks } from '../decks/deckList';
import { isDeckOn } from '../decks/deckRules';
import type SpacedRecallPlugin from '../main';
import { PracticeChoice, practiceCards } from '../practice/practiceCards';
import { choiceText, unansweredText } from '../practice/practiceText';
import type { CardFilter, ReviewScope } from '../review/scope';
import { DEFAULT_SETTINGS, PRACTICE_SECONDS_LIMITS } from '../settings';
import { renderMissingIds } from './missingIds';
import { addNumberField } from './numberField';
import { filterLabels } from './reviewToolbar';

/** What to practice. The pane remembers it from one round to the next. */
export interface PracticeSelection {
	scope: ReviewScope;
	/** Paths of the notes that are not ticked. */
	leftOut: Set<string>;
}

/** The first screen of the practice pane: which cards to ask, and how long to give for each. */
export class PracticeSetup extends Component {
	private readonly headline: HTMLElement;
	private readonly startButton: HTMLButtonElement;
	private readonly notesEl: HTMLElement;
	private readonly footEl: HTMLElement;
	private deckField: DropdownComponent | null = null;
	/** The decks in `deckField`, in its order. Null stands for all of them. */
	private decks: (string | null)[] = [];
	private choice: PracticeChoice = { notes: [], unanswered: 0 };
	private drawn = '';
	/** Owns the button in `footEl`. */
	private foot: Component | null = null;

	constructor(
		parent: HTMLElement,
		private readonly plugin: SpacedRecallPlugin,
		private readonly selection: PracticeSelection,
		private readonly start: (keys: string[]) => void,
	) {
		super();
		const el = parent.createDiv({ cls: 'spaced-recall-setup' });
		const top = el.createDiv({ cls: 'spaced-recall-today' });
		const text = top.createDiv();
		this.headline = text.createEl('h2');
		text.createEl('p', { text: 'Practice leaves your review history, due dates and statistics as they are.' });
		this.startButton = top.createEl('button', { cls: 'mod-cta', text: 'Start' });

		this.addDeckField(new Setting(el).setName('Deck'));
		this.addFilterField(new Setting(el).setName('Cards'));
		this.addTimerFields(new Setting(el).setName('Time limit').setDesc('Say your answer out loud. The right one appears when the time is up.'));

		new Setting(el)
			.setName('Notes')
			.setHeading()
			.addButton((button) => button.setButtonText('Select all').onClick(() => this.tickAll(true)))
			.addButton((button) => button.setButtonText('Select none').onClick(() => this.tickAll(false)));
		this.notesEl = el.createDiv({ cls: 'spaced-recall-notes' });
		this.footEl = el.createDiv({ cls: 'spaced-recall-note' });
	}

	onload(): void {
		this.registerDomEvent(this.startButton, 'click', () => this.start(this.keys()));
		this.registerDomEvent(this.notesEl, 'change', (evt) => {
			const { checked, value } = evt.target as HTMLInputElement;
			this.tick(value, checked);
			this.updateHeadline();
		});
		this.refresh();
	}

	/** So that Enter starts at once. */
	focus(): void {
		this.startButton.focus();
	}

	/** Catches up with changed notes, decks and reviews. */
	refresh(): void {
		const { indexer, scheduler, settings } = this.plugin;
		const { index } = indexer;
		const rows = listDecks(index.allCards());
		const { scope } = this.selection;
		// The last card of the chosen deck may be gone.
		if (!rows.some(({ key }) => key === scope.deck)) scope.deck = null;
		this.choice = practiceCards({ index, history: (key) => scheduler.history(key), decks: settings.decks }, scope, Date.now());

		const deckNames = rows.map((row) => deckLabel(row) + (isDeckOn(row, settings.decks) ? '' : ' (off)'));
		const next = JSON.stringify([scope, deckNames, this.choice, index.stats()]);
		if (next === this.drawn) return;
		this.drawn = next;
		this.decks = [null, ...rows.map(({ key }) => key)];
		this.deckField?.selectEl.empty();
		this.deckField?.addOptions(Object.fromEntries(['All decks', ...deckNames].entries()));
		this.deckField?.setValue(String(this.decks.indexOf(scope.deck)));
		this.drawNotes();
		this.drawFoot();
		this.updateHeadline();
	}

	private addDeckField(setting: Setting): void {
		setting.addDropdown((dropdown) => {
			this.deckField = dropdown.onChange((value) => {
				this.selection.scope.deck = this.decks[Number(value)] ?? null;
				this.refresh();
			});
		});
	}

	private addFilterField(setting: Setting): void {
		setting.addDropdown((dropdown) => {
			for (const [filter, label] of filterLabels(this.plugin.settings.temporaryTag)) dropdown.addOption(filter, label);
			dropdown.setValue(this.selection.scope.filter).onChange((value) => {
				this.selection.scope.filter = value as CardFilter;
				this.refresh();
			});
		});
	}

	private addTimerFields(setting: Setting): void {
		const { settings } = this.plugin;
		const { practiceSeconds } = DEFAULT_SETTINGS;
		addNumberField(setting, { value: settings.practiceSeconds, placeholder: String(practiceSeconds), ...PRACTICE_SECONDS_LIMITS }, async (value) => {
			settings.practiceSeconds = value ?? practiceSeconds;
			await this.plugin.saveSettings();
		});
		const unit = setting.controlEl.createSpan({ text: 'seconds' });
		const field = setting.controlEl.querySelector('input');
		field?.setAttribute('aria-label', `Seconds for each question, ${PRACTICE_SECONDS_LIMITS.min} to ${PRACTICE_SECONDS_LIMITS.max}`);
		const showField = () => {
			field?.toggle(settings.practiceTimer);
			unit.toggle(settings.practiceTimer);
		};
		showField();
		setting.addToggle((toggle) =>
			toggle.setValue(settings.practiceTimer).onChange(async (value) => {
				settings.practiceTimer = value;
				showField();
				await this.plugin.saveSettings();
			}),
		);
	}

	private drawNotes(): void {
		this.notesEl.empty();
		for (const { path, keys } of this.choice.notes) {
			const row = this.notesEl.createEl('label');
			const box = row.createEl('input', { type: 'checkbox', value: path });
			box.checked = !this.selection.leftOut.has(path);
			row.createSpan({ text: path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '') });
			row.createSpan({ cls: 'spaced-recall-folder', text: folderOf(path) });
			row.createSpan({ cls: 'spaced-recall-counts', text: String(keys.length) });
		}
	}

	/** Says which cards are not in the list, and why. */
	private drawFoot(): void {
		if (this.foot) this.removeChild(this.foot);
		this.foot = this.addChild(new Component());
		this.footEl.empty();
		const { notes, unanswered } = this.choice;
		const { index } = this.plugin.indexer;
		if (notes.length === 0 && index.stats().cards > 0) this.footEl.createEl('p', { text: 'There is nothing to practice here. Try another deck or other cards.' });
		if (unanswered > 0) this.footEl.createEl('p', { text: unansweredText(unanswered) });
		renderMissingIds(this.footEl, this.foot, this.plugin);
	}

	private updateHeadline(): void {
		const chosen = this.choice.notes.filter(({ path }) => !this.selection.leftOut.has(path));
		const cards = this.keys().length;
		this.headline.setText(choiceText(cards, chosen.length));
		this.startButton.disabled = cards === 0;
	}

	private keys(): string[] {
		return this.choice.notes.filter(({ path }) => !this.selection.leftOut.has(path)).flatMap(({ keys }) => keys);
	}

	private tick(path: string, isTicked: boolean): void {
		if (isTicked) this.selection.leftOut.delete(path);
		else this.selection.leftOut.add(path);
	}

	/** Ticks or clears every note in the list. Notes of other decks stay as they are. */
	private tickAll(isTicked: boolean): void {
		for (const { path } of this.choice.notes) this.tick(path, isTicked);
		this.notesEl.querySelectorAll('input').forEach((box) => (box.checked = isTicked));
		this.updateHeadline();
	}
}
