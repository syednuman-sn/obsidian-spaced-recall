import { Setting, ToggleComponent } from 'obsidian';
import { NO_DECK } from '../cards/decks';
import { deckLabel, DeckRow, deckSummary, listDecks } from '../decks/deckList';
import { changeDeck, deckSettings, isDeckOn } from '../decks/deckRules';
import type SpacedRecallPlugin from '../main';
import type { DeckSource } from '../settings';
import { DeckModal } from './deckModal';
import { parseTag } from './parseSetting';

/** The deck section of the settings tab. `reindex` applies a changed tag. Returns a function that stops the deck list from following the vault. */
export function addDeckSettings(containerEl: HTMLElement, plugin: SpacedRecallPlugin, reindex: () => void): () => void {
	const { settings } = plugin;

	new Setting(containerEl).setName('Decks').setHeading();

	new Setting(containerEl)
		.setName('Make decks from')
		.setDesc('Tags on a note or on a single card, the folders your notes are in, or both.')
		.addDropdown((dropdown) =>
			dropdown
				.addOptions({ tags: 'Tags', folders: 'Folders', both: 'Tags and folders' })
				.setValue(settings.deckSource)
				.onChange(async (value) => {
					settings.deckSource = value as DeckSource;
					await plugin.saveSettings();
					reindex();
				}),
		);

	new Setting(containerEl)
		.setName('Deck tag')
		.setDesc('Tags under this one name decks. With "review", #review/dbms puts cards in the dbms deck.')
		.addText((text) =>
			text.setValue(settings.deckTagPrefix).onChange(async (value) => {
				settings.deckTagPrefix = parseTag(value);
				await plugin.saveSettings();
				reindex();
			}),
		);

	new Setting(containerEl)
		.setName('Temporary card tag')
		.setDesc('Marks a card, or all cards of a note, as needed only for a while, such as until an exam. Each deck can leave these cards out.')
		.addText((text) =>
			text.setValue(settings.temporaryTag).onChange(async (value) => {
				settings.temporaryTag = parseTag(value);
				await plugin.saveSettings();
				reindex();
			}),
		);

	new Setting(containerEl)
		.setName('Your decks')
		.setDesc('Turn a deck off to pause its cards and sub-decks. They keep their history, so you can turn it on again at any time.');
	const list = containerEl.createDiv({ cls: 'spaced-recall-decks' });
	let update = () => {};
	const draw = () => {
		update = drawDecks(list, plugin, () => update());
	};
	draw();
	return plugin.indexer.onUpdate(draw);
}

/**
 * Lists every deck with a switch and a button for its other settings. Returns
 * a function that brings the rows up to date after `onChange`, since a deck's
 * settings also show on the decks in it.
 */
function drawDecks(el: HTMLElement, plugin: SpacedRecallPlugin, onChange: () => void): () => void {
	el.empty();
	const rows = listDecks(plugin.indexer.index.allCards());
	if (!rows.some(({ key }) => key !== NO_DECK)) el.createEl('p', { cls: 'setting-item-description', text: 'No decks yet. They appear here once a card is in one.' });
	const updates = rows.map((row) => addDeck(el, plugin, row, onChange));
	const updateAll = () => updates.forEach((update) => update());
	updateAll();
	return updateAll;
}

/** Adds one deck and returns a function that brings its row up to date. */
function addDeck(el: HTMLElement, plugin: SpacedRecallPlugin, row: DeckRow, onChange: () => void): () => void {
	const { settings } = plugin;
	const label = deckLabel(row);
	const setting = new Setting(el).setName(label.slice(label.lastIndexOf('/') + 1));
	setting.settingEl.setCssProps({ '--spaced-recall-depth': String(row.depth) });
	setting.addExtraButton((button) =>
		button
			.setIcon('settings')
			.setTooltip(`Settings for ${label}`)
			.onClick(() => new DeckModal(plugin, row, onChange).open()),
	);

	const toggle = new ToggleComponent(setting.controlEl);
	toggle
		.setTooltip('Review this deck')
		.setValue(deckSettings(settings.decks, row.key).active !== false)
		.onChange(async (value) => {
			changeDeck(settings.decks, row.key, { active: value });
			onChange();
			await plugin.saveSettings();
		});

	return () => {
		const isAboveOn = isDeckOn({ ...row, keys: row.keys.slice(1) }, settings.decks);
		toggle.setDisabled(!isAboveOn);
		setting.setDesc(isAboveOn ? deckSummary(row, settings) : `${deckSummary(row, settings)}. Off with the deck above.`);
	};
}
