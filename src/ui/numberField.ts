import type { Setting } from 'obsidian';

export interface NumberFieldOptions {
	value: number | undefined;
	/** What applies while the field is empty. */
	placeholder: string;
	min: number;
	max?: number;
}

/** Adds a field for a whole number to a setting. `save` gets undefined once the field is empty, and is not called while the number is out of range. */
export function addNumberField(setting: Setting, { value, placeholder, min, max }: NumberFieldOptions, save: (value: number | undefined) => Promise<void>): void {
	setting.addText((text) => {
		const { inputEl } = text;
		inputEl.addClass('spaced-recall-number');
		inputEl.type = 'number';
		inputEl.min = String(min);
		if (max !== undefined) inputEl.max = String(max);
		text.setPlaceholder(placeholder)
			.setValue(value === undefined ? '' : String(value))
			.onChange(async (next) => {
				const { valid } = inputEl.validity;
				inputEl.toggleClass('spaced-recall-invalid', !valid);
				if (valid) await save(next === '' ? undefined : Number(next));
			});
	});
}
