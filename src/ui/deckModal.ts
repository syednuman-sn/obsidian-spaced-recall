import { Modal, Setting } from 'obsidian';
import { deckLabel, DeckRow } from '../decks/deckList';
import { changeDeck, deckRetention, DeckSettings, deckSettings, includesTemporary, isShuffled } from '../decks/deckRules';
import type SpacedRecallPlugin from '../main';
import { RETENTION_LIMITS } from '../settings';

interface NumberField {
	name: string;
	desc: string;
	value: number | undefined;
	/** What applies while the field is empty. */
	placeholder: string;
	min: number;
	max?: number;
	change: (value: number | undefined) => DeckSettings;
}

/** The settings of one deck. Each change is saved at once, as in the settings tab. */
export class DeckModal extends Modal {
	constructor(
		private readonly plugin: SpacedRecallPlugin,
		private readonly deck: DeckRow,
		private readonly onChange: () => void,
	) {
		super(plugin.app);
	}

	onOpen(): void {
		const { settings } = this.plugin;
		const own = deckSettings(settings.decks, this.deck.key);
		const above = { ...this.deck, keys: this.deck.keys.slice(1) };
		const inherited = Math.round(deckRetention(above, settings) * 100);
		this.setTitle(deckLabel(this.deck));

		if (settings.temporaryTag !== '') {
			this.addSwitch({
				name: `Include #${settings.temporaryTag} cards`,
				desc: 'Turn this off when you no longer need them, such as after an exam. They keep their history.',
				value: own.includeTemporary !== false,
				fixed: includesTemporary(above, settings.decks) ? undefined : false,
				change: (includeTemporary) => ({ includeTemporary }),
			});
		}
		this.addNumber({
			name: 'Target retention',
			desc: `The chance, in percent, that you remember a card when it comes due. Leave empty to use ${inherited}%.`,
			value: own.desiredRetention === undefined ? undefined : Math.round(own.desiredRetention * 100),
			placeholder: String(inherited),
			min: RETENTION_LIMITS.min * 100,
			max: RETENTION_LIMITS.max * 100,
			change: (percent) => ({ desiredRetention: percent === undefined ? undefined : percent / 100 }),
		});
		this.addNumber({
			name: 'New cards per day',
			desc: 'The most new cards to start in a day, those in sub-decks included. Leave empty for no limit.',
			value: own.newPerDay,
			placeholder: 'No limit',
			min: 0,
			change: (newPerDay) => ({ newPerDay }),
		});
		this.addNumber({
			name: 'Reviews per day',
			desc: 'The most due cards to review in a day, those in sub-decks included. Leave empty for no limit.',
			value: own.reviewsPerDay,
			placeholder: 'No limit',
			min: 0,
			change: (reviewsPerDay) => ({ reviewsPerDay }),
		});
		this.addSwitch({
			name: 'Shuffle new cards',
			desc: 'Bring up new cards in a random order instead of the order of your notes.',
			value: own.shuffleNew === true,
			fixed: isShuffled(above, settings.decks) ? true : undefined,
			change: (shuffleNew) => ({ shuffleNew }),
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}

	/** `fixed` is the value that a deck above this one has set for its sub-decks, if any. */
	private addSwitch(field: { name: string; desc: string; value: boolean; fixed: boolean | undefined; change: (value: boolean) => DeckSettings }): void {
		const { name, desc, value, fixed, change } = field;
		const isFixed = fixed !== undefined;
		new Setting(this.contentEl)
			.setName(name)
			.setDesc(isFixed ? `${desc} The deck above decides this now.` : desc)
			.addToggle((toggle) =>
				toggle
					.setValue(fixed ?? value)
					.setDisabled(isFixed)
					.onChange((next) => this.save(change(next))),
			);
	}

	private addNumber({ name, desc, value, placeholder, min, max, change }: NumberField): void {
		new Setting(this.contentEl)
			.setName(name)
			.setDesc(desc)
			.addText((text) => {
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
						if (valid) await this.save(change(next === '' ? undefined : Number(next)));
					});
			});
	}

	private async save(change: DeckSettings): Promise<void> {
		changeDeck(this.plugin.settings.decks, this.deck.key, change);
		this.onChange();
		await this.plugin.saveSettings();
	}
}
