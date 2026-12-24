import { Setting } from 'obsidian';
import type SpacedRecallPlugin from '../main';
import { modelForWeights, parseWeights } from '../scheduling/weights';

/** Settings most people never need. The section is closed unless one of them is in use. */
export function addAdvancedSettings(containerEl: HTMLElement, plugin: SpacedRecallPlugin): void {
	const { settings } = plugin;
	const section = containerEl.createEl('details', { cls: 'spaced-recall-advanced' });
	section.open = settings.weights.length > 0;
	section.createEl('summary', { text: 'Advanced' });

	const setting = new Setting(section)
		.setName('Weights')
		.setDesc('These numbers describe how fast you forget. The defaults suit most people. If Anki or another optimizer has worked out your own, paste them here. That moves the due dates of existing cards.');
	const status = setting.descEl.createDiv({ cls: 'spaced-recall-status' });
	const inUse = () => (settings.weights.length === 0 ? 'the default weights' : `your own weights (${modelForWeights(settings.weights)})`);

	setting.addTextArea((area) =>
		setting.addExtraButton((reset) => {
			const update = () => {
				status.removeClass('mod-warning');
				status.setText(`Using ${inUse()}.`);
				reset.extraSettingsEl.toggle(settings.weights.length > 0);
			};
			const save = async (weights: number[]) => {
				settings.weights = weights;
				update();
				await plugin.saveSettings();
			};

			area.inputEl.rows = 5;
			area.setPlaceholder('Using the defaults')
				.setValue(settings.weights.join(', '))
				.onChange(async (value) => {
					const parsed = parseWeights(value);
					if (parsed.ok) return save(parsed.weights);
					status.addClass('mod-warning');
					status.setText(`${parsed.error} Still using ${inUse()}.`);
				});
			reset
				.setIcon('rotate-ccw')
				.setTooltip('Go back to the defaults')
				.onClick(async () => {
					area.setValue('');
					await save([]);
				});
			update();
		}),
	);
}
