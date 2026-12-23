import { GradingButtons } from './scheduling/grading';
import { DEFAULT_WEIGHTS, isUsableWeights } from './scheduling/weights';

/** The range of target retention the settings offer. Outside it FSRS gives impractical intervals. */
export const RETENTION_LIMITS = { min: 0.7, max: 0.97 };

/** Settings saved in the plugin's data.json. Later phases add to this. */
export interface SpacedRecallSettings {
	/** Bumped when the settings shape changes, so old data can be migrated. */
	settingsVersion: number;
	/** Callout types whose callout is a card's question, such as `question`. */
	questionCalloutTypes: string[];
	/** Callout types that hold the answer when they directly follow a question callout. */
	answerCalloutTypes: string[];
	/** Notes with this tag are whole-note cards: the title is the front, the body the back. */
	noteCardTag: string;
	/** Tags under this prefix name decks: `#review/dbms` puts a card in the `dbms` deck. */
	deckTagPrefix: string;
	/** Write missing block IDs into notes automatically, once a note is no longer being edited. */
	autoWriteIds: boolean;
	/** FSRS weights: 34 for FSRS-7, or 21, 19 or 17 for older versions. */
	weights: number[];
	/** The chance of recall at which a card comes due. */
	desiredRetention: number;
	/** Offer Again and Good only, or all four grades. */
	gradingButtons: GradingButtons;
	/** Move due dates by a few days so cards learned together drift apart. */
	fuzzDueDates: boolean;
	/** Within that range, prefer the day with the fewest cards due. */
	balanceLoad: boolean;
}

export const DEFAULT_SETTINGS: SpacedRecallSettings = {
	settingsVersion: 1,
	questionCalloutTypes: ['question'],
	answerCalloutTypes: ['answer'],
	noteCardTag: 'card',
	deckTagPrefix: 'review',
	autoWriteIds: true,
	weights: DEFAULT_WEIGHTS,
	desiredRetention: 0.9,
	gradingButtons: 4,
	fuzzDueDates: true,
	balanceLoad: true,
};

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

/**
 * Merges saved data over the defaults. Unknown or malformed input falls back
 * to the defaults, so a corrupt data.json never stops the plugin loading.
 */
export function mergeSettings(saved: unknown): SpacedRecallSettings {
	const settings: SpacedRecallSettings = {
		...DEFAULT_SETTINGS,
		questionCalloutTypes: [...DEFAULT_SETTINGS.questionCalloutTypes],
		answerCalloutTypes: [...DEFAULT_SETTINGS.answerCalloutTypes],
		weights: [...DEFAULT_SETTINGS.weights],
	};
	if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) return settings;
	const s = saved as Record<string, unknown>;
	if (typeof s.settingsVersion === 'number') settings.settingsVersion = s.settingsVersion;
	if (isStringArray(s.questionCalloutTypes)) settings.questionCalloutTypes = [...s.questionCalloutTypes];
	if (isStringArray(s.answerCalloutTypes)) settings.answerCalloutTypes = [...s.answerCalloutTypes];
	if (typeof s.noteCardTag === 'string') settings.noteCardTag = s.noteCardTag;
	if (typeof s.deckTagPrefix === 'string') settings.deckTagPrefix = s.deckTagPrefix;
	if (typeof s.autoWriteIds === 'boolean') settings.autoWriteIds = s.autoWriteIds;
	if (isUsableWeights(s.weights)) settings.weights = [...s.weights];
	if (typeof s.desiredRetention === 'number' && s.desiredRetention >= RETENTION_LIMITS.min && s.desiredRetention <= RETENTION_LIMITS.max) {
		settings.desiredRetention = s.desiredRetention;
	}
	if (s.gradingButtons === 2 || s.gradingButtons === 4) settings.gradingButtons = s.gradingButtons;
	if (typeof s.fuzzDueDates === 'boolean') settings.fuzzDueDates = s.fuzzDueDates;
	if (typeof s.balanceLoad === 'boolean') settings.balanceLoad = s.balanceLoad;
	return settings;
}
