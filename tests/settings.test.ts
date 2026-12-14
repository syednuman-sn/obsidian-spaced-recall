import { describe, expect, it } from 'vitest';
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
