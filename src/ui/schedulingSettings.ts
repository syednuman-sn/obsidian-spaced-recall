import { Setting } from 'obsidian';
import type SpacedRecallPlugin from '../main';
import { DEFAULT_WEIGHTS, modelForWeights, parseWeights } from '../scheduling/weights';
import { RETENTION_LIMITS } from '../settings';

function describeWeights(weights: readonly number[]): string {
	const isDefault = weights.length === DEFAULT_WEIGHTS.length && weights.every((w, i) => w === DEFAULT_WEIGHTS[i]);
	return isDefault ? 'Using the default weights.' : `Using your own weights (${modelForWeights(weights)}).`;
}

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

	const weights = new Setting(containerEl)
		.setName('Weights')
		.setDesc('Paste weights from an optimizer or another app to fit scheduling to your memory. Leave empty for the defaults. Changing them moves the due dates of existing cards.');
	const status = weights.descEl.createDiv({ text: describeWeights(settings.weights) });
	weights.addTextArea((area) => {
		area.setValue(settings.weights.join(', ')).onChange(async (value) => {
			const parsed = parseWeights(value);
			status.toggleClass('mod-warning', !parsed.ok);
			if (!parsed.ok) {
				status.setText(`${parsed.error} Still using the previous weights.`);
				return;
			}
			settings.weights = parsed.weights;
			status.setText(describeWeights(parsed.weights));
			await plugin.saveSettings();
		});
		area.inputEl.rows = 5;
	});
}
