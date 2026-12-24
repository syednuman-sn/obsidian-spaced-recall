import { describe, expect, it } from 'vitest';
import { FSRS6_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-6';
import { DEFAULT_SETTINGS, mergeSettings } from '../src/settings';

describe('mergeSettings', () => {
	it('returns defaults when nothing is saved', () => {
		expect(mergeSettings(null)).toEqual(DEFAULT_SETTINGS);
		expect(mergeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
	});

	it('ignores malformed data', () => {
		expect(mergeSettings('oops')).toEqual(DEFAULT_SETTINGS);
		expect(mergeSettings([1, 2])).toEqual(DEFAULT_SETTINGS);
	});

	it('keeps saved values over defaults', () => {
		expect(mergeSettings({ settingsVersion: 7 }).settingsVersion).toBe(7);
	});

	it('does not share the defaults object', () => {
		const s = mergeSettings(null);
		s.settingsVersion = 99;
		expect(DEFAULT_SETTINGS.settingsVersion).toBe(1);
	});
});

describe('mergeSettings field checks', () => {
	it('keeps valid saved card settings', () => {
		const s = mergeSettings({ questionCalloutTypes: ['faq'], answerCalloutTypes: ['a'], noteCardTag: 'flash', deckTagPrefix: 'srs', autoWriteIds: false });
		expect(s).toMatchObject({ questionCalloutTypes: ['faq'], answerCalloutTypes: ['a'], noteCardTag: 'flash', deckTagPrefix: 'srs', autoWriteIds: false });
	});

	it('falls back per field when a value has the wrong type', () => {
		const s = mergeSettings({ questionCalloutTypes: 'question', answerCalloutTypes: [1], autoWriteIds: 'yes', noteCardTag: 3 });
		expect(s.questionCalloutTypes).toEqual(['question']);
		expect(s.answerCalloutTypes).toEqual(['answer']);
		expect(s.autoWriteIds).toBe(true);
		expect(s.noteCardTag).toBe('card');
	});

	it('does not share the default arrays', () => {
		mergeSettings(null).questionCalloutTypes.push('x');
		expect(DEFAULT_SETTINGS.questionCalloutTypes).toEqual(['question']);
	});
});

describe('mergeSettings scheduling checks', () => {
	it('keeps valid scheduling settings', () => {
		const saved = { weights: [...FSRS6_DEFAULT_WEIGHTS], desiredRetention: 0.85, gradingButtons: 2, fuzzDueDates: false, balanceLoad: false };
		expect(mergeSettings(saved)).toMatchObject(saved);
	});

	it('falls back when weights, retention or buttons are unusable', () => {
		const s = mergeSettings({ weights: [1, 2, 3], desiredRetention: 90, gradingButtons: 3 });
		expect(s).toEqual(DEFAULT_SETTINGS);
	});

	it('does not share the default weights', () => {
		mergeSettings(null).weights.push(1);
		expect(DEFAULT_SETTINGS.weights).toHaveLength(34);
	});
});

describe('mergeSettings deck checks', () => {
	it('keeps valid deck settings', () => {
		const dbms = { active: false, includeTemporary: false, desiredRetention: 0.85, newPerDay: 0, reviewsPerDay: 50, shuffleNew: true };
		const saved = { deckSource: 'both', temporaryTag: 'exam', decks: { dbms } };
		expect(mergeSettings(saved)).toMatchObject(saved);
	});

	it('drops only what is unusable', () => {
		const dbms = { active: 'no', newPerDay: -1, reviewsPerDay: 2.5, desiredRetention: 90, shuffleNew: true };
		const s = mergeSettings({ deckSource: 'dataview', temporaryTag: 4, decks: { dbms, os: null, cn: [] } });
		expect(s).toMatchObject({ deckSource: 'tags', temporaryTag: 'sec' });
		expect(s.decks).toEqual({ dbms: { shuffleNew: true } });
		expect(mergeSettings({ decks: [1] }).decks).toEqual({});
	});

	it('does not share the default decks', () => {
		mergeSettings(null).decks.dbms = { active: false };
		expect(DEFAULT_SETTINGS.decks).toEqual({});
	});
});
