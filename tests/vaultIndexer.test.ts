import { describe, expect, it } from 'vitest';
import { CardIndex } from '../src/cards/cardIndex';
import { VaultIndexer } from '../src/indexing/vaultIndexer';
import { DEFAULT_SETTINGS, SpacedRecallSettings } from '../src/settings';
import { FakeApp } from './mocks/fakeApp';

const settle = async () => {
	for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

async function setup(prepare?: (app: FakeApp) => void, settings: Partial<SpacedRecallSettings> = {}) {
	const app = new FakeApp();
	prepare?.(app);
	const merged = { ...DEFAULT_SETTINGS, ...settings };
	const indexer = new VaultIndexer(app as never, new CardIndex(), () => merged);
	indexer.load();
	await settle();
	return { app, indexer, index: indexer.index };
}

describe('VaultIndexer', () => {
	it('indexes existing notes at start without writing to them', async () => {
		const { app, index } = await setup((a) => {
			a.addNote('a.md', 'q;;a');
			a.addNote('b.md', '> [!question] Q\n\n> [!answer]-\n>');
		});
		expect(index.stats()).toMatchObject({ notes: 2, cards: 2, emptyAnswers: 1, missingIds: 2 });
		expect(app.writes).toBe(0);
	});

	it('updates the index when a note changes', async () => {
		const { app, index } = await setup((a) => a.addNote('a.md', 'q;;a'));
		app.setText('a.md', 'q;;a\nq2;;b');
		expect(index.cardsIn('a.md')).toHaveLength(2);
		app.setText('a.md', 'no cards now');
		expect(index.cardsIn('a.md')).toHaveLength(0);
	});

	it('follows renames and deletes', async () => {
		const { app, index } = await setup((a) => a.addNote('a.md', 'q;;a ^abc123'));
		app.rename('a.md', 'folder/b.md');
		expect(index.get('abc123')?.path).toBe('folder/b.md');
		app.remove('folder/b.md');
		expect(index.get('abc123')).toBeUndefined();
	});

	it('waits until you leave a note you edited before writing IDs', async () => {
		const { app, index } = await setup((a) => {
			a.addNote('a.md', '');
			a.addNote('other.md', '');
		});
		app.open('a.md');
		app.setText('a.md', 'new;;card');
		await settle();
		expect(app.text('a.md')).toBe('new;;card');

		app.open('other.md');
		await settle();
		expect(app.text('a.md')).toMatch(/^new;;card \^[a-z0-9]{6}$/);
		expect(index.stats().missingIds).toBe(0);
	});

	it('does not write IDs to notes changed elsewhere, such as by sync', async () => {
		const { app } = await setup((a) => a.addNote('synced.md', ''));
		app.setText('synced.md', 'q;;a');
		await settle();
		expect(app.text('synced.md')).toBe('q;;a');
	});

	it('does not write IDs automatically when that is turned off', async () => {
		const { app } = await setup((a) => {
			a.addNote('a.md', '');
			a.addNote('b.md', '');
		}, { autoWriteIds: false });
		app.open('a.md');
		app.setText('a.md', 'q;;a');
		app.open('b.md');
		await settle();
		expect(app.text('a.md')).toBe('q;;a');
	});

	it('writes IDs everywhere on request, including whole-note cards', async () => {
		const { app, indexer, index } = await setup((a) => {
			a.addNote('a.md', 'q;;a\n\n> [!question] Q\n\n> [!answer]-\n>');
			a.addNote('Joins.md', '---\ntags: [card, review/dbms]\n---\nInner and outer joins.');
			a.addNote('plain.md', 'nothing');
		});
		const result = await indexer.writeIdsEverywhere();
		expect(result).toEqual({ notes: 2, ids: 3 });
		expect(app.text('Joins.md')).toMatch(/^---\nsr-id: [a-z0-9]{6}\n/);
		expect(app.text('plain.md')).toBe('nothing');
		expect(index.stats()).toMatchObject({ cards: 3, missingIds: 0, duplicateIds: 0 });
		expect((await indexer.writeIdsEverywhere()).ids).toBe(0);
	});

	it('gives a copied note new IDs and leaves the original alone', async () => {
		const { app, indexer, index } = await setup((a) => {
			a.addNote('copy.md', 'q;;a ^orig11', 200);
			a.addNote('orig.md', 'q;;a ^orig11', 100);
		});
		expect(index.get('orig11')?.path).toBe('orig.md');
		await indexer.writeIdsEverywhere();
		expect(app.text('orig.md')).toBe('q;;a ^orig11');
		expect(app.text('copy.md')).toMatch(/^q;;a \^(?!orig11)[a-z0-9]{6}$/);
	});

	it('tells listeners about every change until they stop listening', async () => {
		const { app, indexer } = await setup((a) => a.addNote('a.md', 'q;;a'));
		let calls = 0;
		const stop = indexer.onUpdate(() => calls++);
		app.setText('a.md', 'q;;b');
		app.rename('a.md', 'b.md');
		app.remove('b.md');
		expect(calls).toBe(3);
		await indexer.indexAll();
		expect(calls).toBe(4);
		stop();
		app.setText('c.md', 'q;;a');
		expect(calls).toBe(4);
	});

	it('can write IDs to an edited note that is still the active one', async () => {
		const { app, indexer } = await setup((a) => {
			a.addNote('a.md', '');
			a.addNote('untouched.md', 'q;;a');
		});
		app.open('a.md');
		app.setText('a.md', 'q;;a');
		await indexer.writePendingIds();
		expect(app.text('a.md')).toMatch(/^q;;a \^[a-z0-9]{6}$/);
		expect(app.text('untouched.md')).toBe('q;;a');
	});
});
