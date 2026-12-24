import { describe, expect, it } from 'vitest';
import SpacedRecallPlugin from '../src/main';
import { DEFAULT_SETTINGS } from '../src/settings';
import { FakeApp } from './mocks/fakeApp';

const manifest = { id: 'spaced-recall', dir: '.obsidian/plugins/spaced-recall' };
const settle = async () => {
	for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

async function loaded(app = new FakeApp()) {
	const plugin = new SpacedRecallPlugin(app as never, manifest as never);
	plugin.load();
	await settle();
	return { app, plugin };
}

describe('plugin lifecycle', () => {
	it('loads with default settings, indexes the vault and registers its commands', async () => {
		const app = new FakeApp();
		app.addNote('a.md', 'q;;a\nr;;;s');
		const { plugin } = await loaded(app);
		expect(plugin.settings).toEqual(DEFAULT_SETTINGS);
		expect(plugin.indexer.index.stats().cards).toBe(2);
		const ids = (plugin as unknown as { commands: { id: string }[] }).commands.map((c) => c.id);
		expect(ids).toEqual(['review-cards', 'add-card-ids-current-note', 'add-card-ids-vault', 'show-card-stats', 'rebuild-review-history']);
	});

	it('removes every listener on unload', async () => {
		const { app, plugin } = await loaded();
		expect(app.metaEvents.count('changed')).toBe(1);
		plugin.unload();
		for (const events of [app.vaultEvents, app.metaEvents, app.workspaceEvents]) {
			for (const name of ['changed', 'modify', 'rename', 'delete', 'file-open', 'active-leaf-change']) {
				expect(events.count(name)).toBe(0);
			}
		}
	});

	it('keeps the device ID in local storage across reloads', async () => {
		const app = new FakeApp();
		const first = (await loaded(app)).plugin.reviews.deviceId;
		const second = (await loaded(app)).plugin.reviews.deviceId;
		expect(second).toBe(first);
	});

	it('round-trips saved settings', async () => {
		const { plugin } = await loaded();
		plugin.settings.deckTagPrefix = 'srs';
		await plugin.saveSettings();
		await plugin.loadSettings();
		expect(plugin.settings.deckTagPrefix).toBe('srs');
	});

	it('schedules only the cards in the vault that have their own ID, both ways round', async () => {
		const app = new FakeApp();
		app.addNote('a.md', 'q;;a ^one\nr;;;s ^two\nno id;;x');
		app.addNote('copy.md', 'q;;a ^one', 1);
		const { plugin } = await loaded(app);
		expect(plugin.scheduler.summary()).toEqual({ new: 3, due: 0, later: 0, paused: 0, suspended: 0 });
		await plugin.scheduler.grade('two:rev', 3);
		expect(plugin.scheduler.summary()).toEqual({ new: 2, due: 0, later: 1, paused: 0, suspended: 0 });
	});

	it('applies changed scheduling settings when they are saved', async () => {
		const { plugin } = await loaded();
		plugin.settings.fuzzDueDates = false;
		await plugin.saveSettings();
		const before = plugin.scheduler.options('x')[2]?.dueAt ?? 0;
		plugin.settings.desiredRetention = 0.75;
		await plugin.saveSettings();
		expect(plugin.scheduler.options('x')[2]?.dueAt).toBeGreaterThan(before + 86_400_000);
	});

	it('pauses the cards of a deck that is turned off', async () => {
		const app = new FakeApp();
		app.addNote('a.md', 'q;;a #review/dbms ^one\nr;;s ^two');
		const { plugin } = await loaded(app);
		plugin.settings.decks = { dbms: { active: false } };
		await plugin.saveSettings();
		expect(plugin.scheduler.summary()).toMatchObject({ new: 1, paused: 1 });
	});

	it('takes over settings that were changed on another device', async () => {
		const app = new FakeApp();
		app.addNote('Uni/a.md', 'q;;a ^one');
		const { plugin } = await loaded(app);
		const { settings } = plugin;
		await plugin.saveData({ deckSource: 'folders', decks: { uni: { active: false } } });
		await plugin.onExternalSettingsChange();
		expect(plugin.indexer.index.get('one')?.decks.map((deck) => deck.name)).toEqual(['Uni']);
		expect(plugin.scheduler.summary()).toMatchObject({ new: 0, paused: 1 });
		// The settings screen may be open, and holds on to this object.
		expect(plugin.settings).toBe(settings);
	});
});
