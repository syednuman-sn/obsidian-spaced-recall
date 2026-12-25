import type { DeckSettings, DeckSettingsMap } from './decks/deckRules';
import { GradingButtons } from './scheduling/grading';
import { areDefaultWeights, isUsableWeights } from './scheduling/weights';

/** The range of target retention the settings offer. Outside it FSRS gives impractical intervals. */
export const RETENTION_LIMITS = { min: 0.7, max: 0.97 };

/** The range of time limits for a question in practice, in seconds. */
export const PRACTICE_SECONDS_LIMITS = { min: 3, max: 600 };

/** Where deck names come from. */
export type DeckSource = 'tags' | 'folders' | 'both';

/** Settings saved in the plugin's data.json. Later phases add to this. */
export interface SpacedRecallSettings {
	/** Bumped when the settings shape changes, so old data can be migrated. */
	settingsVersion: number;
	/** Callout types whose callout is a card's question, such as `question`. */
	questionCalloutTypes: string[];
	/** Callout types that hold the answer when they directly follow a question callout. */
	answerCalloutTypes: string[];
	/** Makes a card of the heading it is on and the text below it, or of the whole note if it is anywhere else. */
	noteCardTag: string;
	/** Whether tags, folders or both put cards in decks. */
	deckSource: DeckSource;
	/** Tags under this prefix name decks: `#review/dbms` puts a card in the `dbms` deck. */
	deckTagPrefix: string;
	/** Cards or notes with this tag are only needed for a while. Each deck can leave them out. */
	temporaryTag: string;
	/** Settings of single decks. */
	decks: DeckSettingsMap;
	/** Write missing block IDs into notes automatically, once a note is no longer being edited. */
	autoWriteIds: boolean;
	/** The user's own FSRS weights: 34 for FSRS-7, or 21, 19 or 17 for older versions. Empty for the defaults. */
	weights: number[];
	/** The chance of recall at which a card comes due. */
	desiredRetention: number;
	/** Offer Again and Good only, or all four grades. */
	gradingButtons: GradingButtons;
	/** Move due dates by a few days so cards learned together drift apart. */
	fuzzDueDates: boolean;
	/** Within that range, prefer the day with the fewest cards due. */
	balanceLoad: boolean;
	/** Point out cards that were forgotten this many times, or none if 0. */
	leechThreshold: number;
	/** Give each question in practice a time limit. */
	practiceTimer: boolean;
	/** That limit, in seconds. */
	practiceSeconds: number;
}

export const DEFAULT_SETTINGS: SpacedRecallSettings = {
	settingsVersion: 1,
	questionCalloutTypes: ['question'],
	answerCalloutTypes: ['answer'],
	noteCardTag: 'card',
	deckSource: 'tags',
	deckTagPrefix: 'review',
	temporaryTag: 'sec',
	decks: {},
	autoWriteIds: true,
	weights: [],
	desiredRetention: 0.9,
	gradingButtons: 4,
	fuzzDueDates: true,
	balanceLoad: true,
	leechThreshold: 8,
	practiceTimer: false,
	practiceSeconds: 15,
};

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function isRetention(value: unknown): value is number {
	return typeof value === 'number' && value >= RETENTION_LIMITS.min && value <= RETENTION_LIMITS.max;
}

function isCount(value: unknown): value is number {
	return Number.isInteger(value) && (value as number) >= 0;
}

function isPracticeSeconds(value: unknown): value is number {
	return isCount(value) && value >= PRACTICE_SECONDS_LIMITS.min && value <= PRACTICE_SECONDS_LIMITS.max;
}

/** Reads saved deck settings, leaving out whatever is unusable. */
function readDecks(saved: unknown): DeckSettingsMap {
	const decks: DeckSettingsMap = {};
	if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) return decks;
	for (const [key, value] of Object.entries(saved)) {
		if (value === null || typeof value !== 'object') continue;
		const { active, includeTemporary, desiredRetention, newPerDay, reviewsPerDay, shuffleNew } = value as Record<string, unknown>;
		const deck: DeckSettings = {};
		if (typeof active === 'boolean') deck.active = active;
		if (typeof includeTemporary === 'boolean') deck.includeTemporary = includeTemporary;
		if (isRetention(desiredRetention)) deck.desiredRetention = desiredRetention;
		if (isCount(newPerDay)) deck.newPerDay = newPerDay;
		if (isCount(reviewsPerDay)) deck.reviewsPerDay = reviewsPerDay;
		if (typeof shuffleNew === 'boolean') deck.shuffleNew = shuffleNew;
		if (Object.keys(deck).length > 0) decks[key] = deck;
	}
	return decks;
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
		decks: {},
	};
	if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) return settings;
	const s = saved as Record<string, unknown>;
	if (typeof s.settingsVersion === 'number') settings.settingsVersion = s.settingsVersion;
	if (isStringArray(s.questionCalloutTypes)) settings.questionCalloutTypes = [...s.questionCalloutTypes];
	if (isStringArray(s.answerCalloutTypes)) settings.answerCalloutTypes = [...s.answerCalloutTypes];
	if (typeof s.noteCardTag === 'string') settings.noteCardTag = s.noteCardTag;
	if (s.deckSource === 'tags' || s.deckSource === 'folders' || s.deckSource === 'both') settings.deckSource = s.deckSource;
	if (typeof s.deckTagPrefix === 'string') settings.deckTagPrefix = s.deckTagPrefix;
	if (typeof s.temporaryTag === 'string') settings.temporaryTag = s.temporaryTag;
	settings.decks = readDecks(s.decks);
	if (typeof s.autoWriteIds === 'boolean') settings.autoWriteIds = s.autoWriteIds;
	// Older versions saved the defaults in full.
	if (isUsableWeights(s.weights) && !areDefaultWeights(s.weights)) settings.weights = [...s.weights];
	if (isRetention(s.desiredRetention)) settings.desiredRetention = s.desiredRetention;
	if (s.gradingButtons === 2 || s.gradingButtons === 4) settings.gradingButtons = s.gradingButtons;
	if (typeof s.fuzzDueDates === 'boolean') settings.fuzzDueDates = s.fuzzDueDates;
	if (typeof s.balanceLoad === 'boolean') settings.balanceLoad = s.balanceLoad;
	if (isCount(s.leechThreshold)) settings.leechThreshold = s.leechThreshold;
	if (typeof s.practiceTimer === 'boolean') settings.practiceTimer = s.practiceTimer;
	if (isPracticeSeconds(s.practiceSeconds)) settings.practiceSeconds = s.practiceSeconds;
	return settings;
}
