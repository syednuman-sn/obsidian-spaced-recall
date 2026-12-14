import { describe, expect, it } from 'vitest';
import SpacedRecallPlugin from '../src/main';
import { DEFAULT_SETTINGS } from '../src/settings';

describe('plugin lifecycle', () => {
	it('loads with default settings and unloads cleanly', async () => {
		const plugin = new SpacedRecallPlugin({} as never, {} as never);
		await plugin.onload();
		expect(plugin.settings).toEqual(DEFAULT_SETTINGS);
		expect(() => plugin.onunload()).not.toThrow();
	});

	it('round-trips saved settings', async () => {
		const plugin = new SpacedRecallPlugin({} as never, {} as never);
		await plugin.onload();
		plugin.settings.settingsVersion = 2;
		await plugin.saveSettings();
		await plugin.loadSettings();
		expect(plugin.settings.settingsVersion).toBe(2);
	});
});
