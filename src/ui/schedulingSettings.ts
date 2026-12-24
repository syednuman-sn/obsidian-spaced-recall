import { Setting } from 'obsidian';
import type SpacedRecallPlugin from '../main';
import { DEFAULT_SETTINGS, RETENTION_LIMITS } from '../settings';
import { addNumberField } from './numberField';

/** The scheduling section of the settings tab. */
export function addSchedulingSettings(containerEl: HTMLElement, plugin: SpacedRecallPlugin): void {
	const { settings } = plugin;

	new Setting(containerEl).setName('Scheduling').setHeading();

	new Setting(containerEl)
		.setName('Target retention')
		.setDesc('The chance, in percent, that you remember a card when it comes due. Higher means more reviews. Changing it moves the due dates of existing cards.')
		.addSlider((slider) =>
			slider
				.setLimits(RETENTION_LIMITS.min * 100, RETENTION_LIMITS.max * 100, 1)
				.setValue(Math.round(settings.desiredRetention * 100))
				.setDynamicTooltip()
				.onChange(async (value) => {
					settings.desiredRetention = value / 100;
					await plugin.saveSettings();
				}),
		);

	new Setting(containerEl)
		.setName('Answer buttons')
		.setDesc('How many grades to choose from when you review. You can switch at any time.')
		.addDropdown((dropdown) =>
			dropdown
				.addOption('4', 'Again, hard, good, easy')
				.addOption('2', 'Again, good')
				.setValue(String(settings.gradingButtons))
				.onChange(async (value) => {
					settings.gradingButtons = value === '2' ? 2 : 4;
					await plugin.saveSettings();
				}),
		);

	new Setting(containerEl)
		.setName('Vary due dates')
		.setDesc('Move longer intervals by a few days, so cards you learned together do not stay together.')
		.addToggle((toggle) =>
			toggle.setValue(settings.fuzzDueDates).onChange(async (value) => {
				settings.fuzzDueDates = value;
				await plugin.saveSettings();
			}),
		);

	new Setting(containerEl)
		.setName('Even out daily reviews')
		.setDesc('When varying a due date, choose the day with the fewest cards due. Needs the setting above.')
		.addToggle((toggle) =>
			toggle.setValue(settings.balanceLoad).onChange(async (value) => {
				settings.balanceLoad = value;
				await plugin.saveSettings();
			}),
		);

	const { leechThreshold } = DEFAULT_SETTINGS;
	addNumberField(
		new Setting(containerEl)
			.setName('Often forgotten cards')
			.setDesc('Point out a card once you have forgotten it this many times, so that you can rewrite or suspend it. Enter 0 to turn this off.'),
		{ value: settings.leechThreshold, placeholder: String(leechThreshold), min: 0 },
		async (value) => {
			settings.leechThreshold = value ?? leechThreshold;
			await plugin.saveSettings();
		},
	);
}
