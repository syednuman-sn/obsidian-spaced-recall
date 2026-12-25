import { App, debounce, PluginSettingTab, Setting } from 'obsidian';
import type SpacedRecallPlugin from '../main';
import { addAdvancedSettings } from './advancedSettings';
import { addDeckSettings } from './deckSettings';
import { parseList, parseTag } from './parseSetting';
import { addSchedulingSettings } from './schedulingSettings';

export class SpacedRecallSettingTab extends PluginSettingTab {
	/** Re-index once typing stops, since parser settings change what counts as a card. */
	private reindex = debounce(() => void this.plugin.indexer.indexAll(), 1000, true);
	private stopFollowing: () => void = () => {};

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
			.setName('Card tag')
			.setDesc(
				'On a heading, this tag makes a card of the heading and the text below it. Anywhere else in a note it makes a card of the whole note: the title is the question and the body the answer. With "card", #card/dbms also puts the card in the dbms deck.',
			)
			.addText((text) =>
				text.setValue(settings.noteCardTag).onChange(async (value) => {
					settings.noteCardTag = parseTag(value);
					await this.plugin.saveSettings();
					this.reindex();
				}),
			);

		new Setting(containerEl)
			.setName('Add card IDs automatically')
			.setDesc('Write a block ID for each new card in notes you edit on this device, once you leave the note.')
			.addToggle((toggle) =>
				toggle.setValue(settings.autoWriteIds).onChange(async (value) => {
					settings.autoWriteIds = value;
					await this.plugin.saveSettings();
				}),
			);

		this.stopFollowing();
		this.stopFollowing = addDeckSettings(containerEl, this.plugin, this.reindex);
		addSchedulingSettings(containerEl, this.plugin);

		new Setting(containerEl).setName('Review history').setHeading();

		const { folder } = this.plugin.reviews;
		const place =
			folder === ''
				? 'at the top of your vault. Obsidian does not list them there.'
				: `in "${folder}". You can rename or move this folder like any other. It looks empty, as Obsidian does not list this kind of file.`;
		new Setting(containerEl).setName('Folder').setDesc(`Your reviews are kept ${place} If you use Obsidian Sync, turn on "Sync all other types" on each device.`);

		addAdvancedSettings(containerEl, this.plugin);
	}

	hide(): void {
		this.stopFollowing();
		super.hide();
	}
}
