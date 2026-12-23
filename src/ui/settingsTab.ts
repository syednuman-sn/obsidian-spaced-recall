import { App, debounce, PluginSettingTab, Setting } from 'obsidian';
import type SpacedRecallPlugin from '../main';
import { addSchedulingSettings } from './schedulingSettings';

function parseList(value: string): string[] {
	return value
		.split(',')
		.map((v) => v.trim())
		.filter((v) => v !== '');
}

export class SpacedRecallSettingTab extends PluginSettingTab {
	/** Re-index once typing stops, since parser settings change what counts as a card. */
	private reindex = debounce(() => void this.plugin.indexer.indexAll(), 1000, true);

	constructor(
		app: App,
		private readonly plugin: SpacedRecallPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		const settings = this.plugin.settings;
		containerEl.empty();

		new Setting(containerEl).setName('Cards').setHeading();

		new Setting(containerEl)
			.setName('Question callouts')
			.setDesc('Callout types that hold a question, separated by commas. The answer is the callout right after it.')
			.addText((text) =>
				text.setValue(settings.questionCalloutTypes.join(', ')).onChange(async (value) => {
					settings.questionCalloutTypes = parseList(value);
					await this.plugin.saveSettings();
					this.reindex();
				}),
			);

		new Setting(containerEl)
			.setName('Answer callouts')
			.setDesc('Callout types that hold an answer, separated by commas.')
			.addText((text) =>
				text.setValue(settings.answerCalloutTypes.join(', ')).onChange(async (value) => {
					settings.answerCalloutTypes = parseList(value);
					await this.plugin.saveSettings();
					this.reindex();
				}),
			);

		new Setting(containerEl)
			.setName('Whole-note card tag')
			.setDesc('Notes with this tag become one card: the title is the question and the body the answer.')
			.addText((text) =>
				text.setValue(settings.noteCardTag).onChange(async (value) => {
					settings.noteCardTag = value.trim().replace(/^#/, '');
					await this.plugin.saveSettings();
					this.reindex();
				}),
			);

		new Setting(containerEl)
			.setName('Deck tag')
			.setDesc('Tags under this one name decks. With "review", #review/dbms puts cards in the dbms deck.')
			.addText((text) =>
				text.setValue(settings.deckTagPrefix).onChange(async (value) => {
					settings.deckTagPrefix = value.trim().replace(/^#/, '');
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName('Add card IDs automatically')
			.setDesc('Write a block ID after each new card in notes you edit on this device, once you leave the note.')
			.addToggle((toggle) =>
				toggle.setValue(settings.autoWriteIds).onChange(async (value) => {
					settings.autoWriteIds = value;
					await this.plugin.saveSettings();
				}),
			);

		addSchedulingSettings(containerEl, this.plugin);
	}
}
