import { describe, expect, it } from 'vitest';
import { getDeviceId, DEVICE_ID_KEY } from '../src/storage/deviceId';
import { serializeEvent } from '../src/storage/events';
import { ReviewStore } from '../src/storage/reviewStore';
import { MemoryAdapter } from './mocks/memoryAdapter';

const DIR = '.obsidian/plugins/spaced-recall';
const HISTORY = 'Spaced Recall history';

function store(adapter: MemoryAdapter, device: string, start = 1000) {
	let now = start;
	const clock = () => (now += 10);
	return new ReviewStore(adapter, () => adapter.vaultFiles(), DIR, device, clock, () => 0.5);
}

/** A line of a log, with a review by `device`. */
function line(device: string, id: string, t: number, card = 'c'): string {
	return `${serializeEvent({ v: 1, id, device, t, card, type: 'review', rating: 3 })}\n`;
}

function logs(adapter: MemoryAdapter): string[] {
	return adapter.vaultFiles().filter((path) => path.endsWith('.jsonl'));
}

describe('ReviewStore', () => {
	it('appends to this device’s own log only', async () => {
		const adapter = new MemoryAdapter();
		const s = store(adapter, 'phone');
		await s.load();
		await s.record({ type: 'review', card: 'abc', rating: 3, durationMs: 900 });
		await s.record({ type: 'suspend', card: 'abc' });
		expect(logs(adapter)).toEqual([`${HISTORY}/spaced-recall-phone.jsonl`]);
		const lines = (await adapter.read(`${HISTORY}/spaced-recall-phone.jsonl`)).split('\n');
		expect(lines).toHaveLength(3);
		expect(lines[2]).toBe('');
		expect(JSON.parse(lines[0] ?? '')).toMatchObject({ v: 1, device: 'phone', card: 'abc', type: 'review', rating: 3, durationMs: 900 });
		expect(s.get('abc')).toMatchObject({ suspended: true, reviews: [{ rating: 3 }] });
	});

	it('gives each event a unique id', async () => {
		const adapter = new MemoryAdapter();
		const s = new ReviewStore(adapter, () => adapter.vaultFiles(), DIR, 'phone', () => 5, () => 0);
		await s.load();
		const a = await s.record({ type: 'reset', card: 'c' });
		const b = await s.record({ type: 'reset', card: 'c' });
		expect(a.id).not.toBe(b.id);
	});

	it('merges logs from several devices on load', async () => {
		const adapter = new MemoryAdapter();
		const phone = store(adapter, 'phone', 1000);
		const laptop = store(adapter, 'laptop', 1005);
		await phone.load();
		await laptop.load();
		await phone.record({ type: 'review', card: 'c', rating: 3 }); // t=1010
		await laptop.record({ type: 'review', card: 'c', rating: 1 }); // t=1015
		await phone.record({ type: 'review', card: 'c', rating: 4 }); // t=1020

		const fresh = store(adapter, 'tablet');
		expect(await fresh.load()).toBe('replay');
		expect(fresh.get('c')?.reviews.map((r) => [r.t, r.device])).toEqual([
			[1010, 'phone'],
			[1015, 'laptop'],
			[1020, 'phone'],
		]);
	});

	it('starts from the cache when no log changed', async () => {
		const adapter = new MemoryAdapter();
		const s = store(adapter, 'phone');
		await s.load();
		await s.record({ type: 'review', card: 'c', rating: 3 });
		await s.saveCache();

		const again = store(adapter, 'phone', 5000);
		expect(await again.load()).toBe('cache');
		expect(again.get('c')?.reviews).toHaveLength(1);
	});

	it('replays instead of using a cache from before due dates were logged', async () => {
		const adapter = new MemoryAdapter();
		const s = store(adapter, 'phone');
		await s.load();
		await s.record({ type: 'review', card: 'c', rating: 3, due: 9000 });
		await s.saveCache();
		const old = JSON.parse(await adapter.read(s.cachePath)) as { v: number; cards: [string, { reviews: { due?: number }[] }][] };
		old.v = 1;
		delete old.cards[0]?.[1].reviews[0]?.due;
		await adapter.write(s.cachePath, JSON.stringify(old));

		const again = store(adapter, 'phone', 5000);
		expect(await again.load()).toBe('replay');
		expect(again.get('c')?.reviews[0]?.due).toBe(9000);
	});

	it('replays instead of trusting a stale cache', async () => {
		const adapter = new MemoryAdapter();
		const phone = store(adapter, 'phone');
		await phone.load();
		await phone.record({ type: 'review', card: 'c', rating: 3 });
		await phone.saveCache();

		// Another device's log syncs in.
		await adapter.write(`${HISTORY}/spaced-recall-laptop.jsonl`, line('laptop', 'x1', 1));

		const again = store(adapter, 'phone', 5000);
		expect(await again.load()).toBe('replay');
		expect(again.get('c')?.reviews.map((r) => r.device)).toEqual(['laptop', 'phone']);
	});

	it('ignores a corrupt or foreign cache', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write(`${DIR}/cache/phone.json`, '{not json');
		expect(await store(adapter, 'phone').load()).toBe('replay');
		await adapter.write(`${DIR}/cache/phone.json`, JSON.stringify({ v: 1, device: 'other', fingerprint: {}, last: null, cards: [] }));
		expect(await store(adapter, 'phone').load()).toBe('replay');
	});

	it('can rebuild everything after the cache is deleted', async () => {
		const adapter = new MemoryAdapter();
		const s = store(adapter, 'phone');
		await s.load();
		await s.record({ type: 'review', card: 'c', rating: 2 });
		adapter.files.delete(`${DIR}/cache/phone.json`);
		const again = store(adapter, 'phone');
		expect(await again.load()).toBe('replay');
		expect(again.get('c')?.reviews[0]?.rating).toBe(2);
	});

	it('refresh picks up another device’s new events', async () => {
		const adapter = new MemoryAdapter();
		const phone = store(adapter, 'phone', 1000);
		const laptop = store(adapter, 'laptop', 2000);
		await phone.load();
		await laptop.load();
		expect(await phone.refresh()).toBe(false);
		await laptop.record({ type: 'review', card: 'c', rating: 4 });
		expect(await phone.refresh()).toBe(true);
		expect(phone.get('c')?.reviews[0]?.device).toBe('laptop');
		expect(await phone.refresh()).toBe(false);
	});

	it('keeps a grade that is given while another device’s log is being read', async () => {
		const adapter = new MemoryAdapter();
		const s = store(adapter, 'phone');
		await s.load();
		await adapter.write(`${HISTORY}/spaced-recall-laptop.jsonl`, line('laptop', 'a', 1));
		const read = adapter.read.bind(adapter);
		adapter.read = async (path) => {
			const text = await read(path);
			await new Promise((resolve) => setTimeout(resolve, 5));
			return text;
		};
		await Promise.all([s.refresh(), s.record({ type: 'review', card: 'c', rating: 4 })]);
		expect(s.get('c')?.reviews.map((r) => r.device)).toEqual(['laptop', 'phone']);
	});

	it('does not need a refresh after its own writes', async () => {
		const adapter = new MemoryAdapter();
		const s = store(adapter, 'phone');
		await s.load();
		await s.record({ type: 'review', card: 'c', rating: 3 });
		expect(await s.refresh()).toBe(false);
	});

	it('keeps the shared order when this device’s clock is behind', async () => {
		const adapter = new MemoryAdapter();
		const laptop = store(adapter, 'laptop', 5000);
		await laptop.load();
		await laptop.record({ type: 'review', card: 'c', rating: 1 }); // t=5010
		const phone = store(adapter, 'phone', 1000);
		await phone.load();
		await phone.record({ type: 'review', card: 'c', rating: 4 }); // t=1010, earlier
		expect(phone.get('c')?.reviews.map((r) => r.t)).toEqual([1010, 5010]);
	});

	it('skips unreadable lines and starts a new line after a torn write', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write(`${HISTORY}/spaced-recall-phone.jsonl`, `${line('phone', 'a', 1)}{"id":"b","t":`);
		const s = store(adapter, 'phone');
		await s.load();
		expect(s.skippedLines).toBe(1);
		await s.record({ type: 'review', card: 'c', rating: 2 });
		await s.rebuild();
		expect(s.skippedLines).toBe(1);
		expect(s.get('c')?.reviews.map((r) => r.rating)).toEqual([3, 2]);
	});

	it('starts a new line after a write that failed halfway', async () => {
		const adapter = new MemoryAdapter();
		const s = store(adapter, 'phone');
		await s.load();
		await s.record({ type: 'review', card: 'c', rating: 1 });
		const append = adapter.append.bind(adapter);
		adapter.append = async (path, data) => {
			await append(path, data.slice(0, 20));
			throw new Error('disk full');
		};
		await expect(s.record({ type: 'review', card: 'c', rating: 2 })).rejects.toThrow('disk full');
		adapter.append = append;
		await s.record({ type: 'review', card: 'c', rating: 3 });
		await s.rebuild();
		expect(s.get('c')?.reviews.map((r) => r.rating)).toEqual([1, 3]);
	});

	it('ignores files that are not logs', async () => {
		const adapter = new MemoryAdapter();
		for (const name of ['spaced-recall-phone.txt', 'transactions.jsonl', 'my spaced-recall-phone.jsonl']) {
			await adapter.write(`${HISTORY}/${name}`, line('phone', 'x', 1));
		}
		const s = store(adapter, 'phone');
		await s.load();
		expect(s.histories()).toEqual([]);
	});
});

describe('ReviewStore finding the logs', () => {
	it('follows a folder that was renamed or moved', async () => {
		const adapter = new MemoryAdapter();
		const s = store(adapter, 'phone');
		await s.load();
		await s.record({ type: 'review', card: 'c', rating: 3 });
		adapter.moveFolder(HISTORY, 'Study/Recall log');
		await s.record({ type: 'review', card: 'c', rating: 4 });
		expect(logs(adapter)).toEqual(['Study/Recall log/spaced-recall-phone.jsonl']);
		expect(s.folder).toBe('Study/Recall log');

		const again = store(adapter, 'phone', 5000);
		await again.load();
		expect(again.get('c')?.reviews.map((r) => r.rating)).toEqual([3, 4]);
	});

	it('starts the log of a new device beside those of the others', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write('Study/spaced-recall-laptop.jsonl', line('laptop', 'a', 1));
		const s = store(adapter, 'phone');
		await s.load();
		expect(s.folder).toBe('Study');
		await s.record({ type: 'review', card: 'c', rating: 3 });
		expect(logs(adapter)).toEqual(['Study/spaced-recall-laptop.jsonl', 'Study/spaced-recall-phone.jsonl']);
	});

	it('also works with the logs outside any folder', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write('spaced-recall-laptop.jsonl', line('laptop', 'a', 1));
		const s = store(adapter, 'phone');
		await s.load();
		await s.record({ type: 'review', card: 'c', rating: 3 });
		expect(logs(adapter)).toEqual(['spaced-recall-laptop.jsonl', 'spaced-recall-phone.jsonl']);
	});

	it('reads logs that ended up in different folders', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write('Old name/spaced-recall-laptop.jsonl', line('laptop', 'a', 1));
		await adapter.write('New name/spaced-recall-tablet.jsonl', line('tablet', 'a', 2));
		const s = store(adapter, 'phone');
		await s.load();
		expect(s.get('c')?.reviews.map((r) => r.device)).toEqual(['laptop', 'tablet']);
	});

	it('reads the second copy that a sync tool made of a log', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write(`${HISTORY}/spaced-recall-phone.jsonl`, line('phone', 'a', 1));
		await adapter.write(`${HISTORY}/spaced-recall-phone.sync-conflict-20261224-101500.jsonl`, line('phone', 'a', 1) + line('phone', 'b', 2));
		const s = store(adapter, 'phone');
		await s.load();
		expect(s.get('c')?.reviews.map((r) => r.t)).toEqual([1, 2]);
	});

	it('goes on in the longest copy of its own log, so that nothing goes to a backup', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write('Backup/spaced-recall-phone.jsonl', line('phone', 'a', 1));
		await adapter.write(`${HISTORY}/spaced-recall-phone.jsonl`, line('phone', 'a', 1) + line('phone', 'b', 2));
		await adapter.write('Older backup/spaced-recall-phone.jsonl', line('phone', 'a', 1));
		const s = store(adapter, 'phone');
		await s.load();
		await s.record({ type: 'review', card: 'c', rating: 3 });
		expect((await adapter.read(`${HISTORY}/spaced-recall-phone.jsonl`)).split('\n')).toHaveLength(4);
	});
});

describe('ReviewStore with logs in the plugin folder, where older versions kept them', () => {
	const OLD = `${DIR}/reviews`;
	const OWN = `${HISTORY}/spaced-recall-phone.jsonl`;

	it('keeps those reviews when the plugin folder is deleted', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write(`${OLD}/phone.jsonl`, line('phone', 'a', 1) + line('phone', 'b', 3));
		await adapter.write(`${OLD}/tablet.jsonl`, line('tablet', 'a', 2));
		await store(adapter, 'phone').load();
		// This is what Obsidian does when the user uninstalls the plugin.
		adapter.deleteFolder(DIR);

		const again = store(adapter, 'phone');
		await again.load();
		expect(again.get('c')?.reviews.map((r) => [r.t, r.device])).toEqual([
			[1, 'phone'],
			[2, 'tablet'],
			[3, 'phone'],
		]);
	});

	it('copies them once and leaves the old files alone', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write(`${OLD}/phone.jsonl`, line('phone', 'a', 1));
		const s = store(adapter, 'phone');
		await s.load();
		await s.refresh();
		await s.record({ type: 'review', card: 'c', rating: 4 });
		await s.rebuild();
		await store(adapter, 'phone', 5000).load();
		expect((await adapter.read(OWN)).split('\n')).toHaveLength(3);
		expect(await adapter.read(`${OLD}/phone.jsonl`)).toBe(line('phone', 'a', 1));
	});

	it('goes on copying what another device adds with an older version', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write(`${OLD}/tablet.jsonl`, line('tablet', 'a', 1));
		const s = store(adapter, 'phone');
		await s.load();
		await adapter.append(`${OLD}/tablet.jsonl`, line('tablet', 'b', 2));
		expect(await s.refresh()).toBe(true);
		expect(s.get('c')?.reviews).toHaveLength(2);
		expect(await adapter.read(OWN)).toBe(line('tablet', 'a', 1) + line('tablet', 'b', 2));
	});

	it('does not copy what another device has in its own log by now', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write(`${OLD}/tablet.jsonl`, line('tablet', 'a', 1));
		await adapter.write(`${HISTORY}/spaced-recall-tablet.jsonl`, line('tablet', 'a', 1) + line('tablet', 'b', 2));
		const s = store(adapter, 'phone');
		await s.load();
		expect(s.get('c')?.reviews).toHaveLength(2);
		expect(logs(adapter)).toEqual([`${HISTORY}/spaced-recall-tablet.jsonl`]);
	});

	it('has them even if they cannot be copied, and tries again later', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write(`${OLD}/phone.jsonl`, line('phone', 'a', 1));
		const append = adapter.append.bind(adapter);
		adapter.append = () => Promise.reject(new Error('disk full'));
		const s = store(adapter, 'phone');
		await expect(s.load()).rejects.toThrow('disk full');
		expect(s.get('c')?.reviews).toHaveLength(1);

		adapter.append = append;
		await s.refresh();
		expect(await adapter.read(OWN)).toBe(line('phone', 'a', 1));
	});
});

describe('ReviewStore when history goes missing', () => {
	const LAPTOP = `${HISTORY}/spaced-recall-laptop.jsonl`;

	/** A phone that knows two reviews by a laptop and one of its own. */
	async function setup() {
		const adapter = new MemoryAdapter();
		await adapter.write(LAPTOP, line('laptop', 'a', 1) + line('laptop', 'b', 2));
		const phone = store(adapter, 'phone');
		await phone.load();
		await phone.record({ type: 'review', card: 'c', rating: 3 });
		await phone.saveCache();
		return { adapter, phone };
	}

	it('counts what is gone after a log was deleted', async () => {
		const { adapter, phone } = await setup();
		expect(phone.missing).toBe(0);
		adapter.files.delete(LAPTOP);
		await phone.refresh();
		expect(phone.missing).toBe(2);
	});

	it('notices at the next start too, but only once', async () => {
		const { adapter } = await setup();
		adapter.deleteFolder(HISTORY);
		const next = store(adapter, 'phone');
		await next.load();
		expect(next.missing).toBe(3);
		const later = store(adapter, 'phone');
		await later.load();
		expect(later.missing).toBe(0);
	});

	it('does not mistake a moved folder or an undo for that', async () => {
		const { adapter, phone } = await setup();
		adapter.moveFolder(HISTORY, 'Study');
		expect(await phone.refresh()).toBe(true);
		expect(phone.missing).toBe(0);
		const wrong = await phone.record({ type: 'review', card: 'c', rating: 1 });
		await phone.record({ type: 'undo', card: 'c', undoes: wrong.id });
		expect(phone.missing).toBe(0);
	});
});

describe('ReviewStore.onUpdate', () => {
	it('tells of every change, with the new history in place', async () => {
		const adapter = new MemoryAdapter();
		const phone = store(adapter, 'phone');
		await phone.load();
		const seen: (number | undefined)[] = [];
		const stop = phone.onUpdate(() => seen.push(phone.get('abc')?.reviews.length));

		const { id } = await phone.record({ type: 'review', card: 'abc', rating: 3 }, 1);
		await phone.record({ type: 'undo', card: 'abc', undoes: id }, 2);
		await store(adapter, 'laptop').record({ type: 'review', card: 'abc', rating: 3 }, 3);
		await phone.refresh();
		await phone.refresh();
		expect(seen).toEqual([1, undefined, 1]);

		stop();
		await phone.record({ type: 'review', card: 'abc', rating: 3 }, 4);
		expect(seen).toHaveLength(3);
	});
});

describe('ReviewStore undo', () => {
	it('takes a review back, also for the next start and for other devices', async () => {
		const adapter = new MemoryAdapter();
		const phone = store(adapter, 'phone');
		await phone.load();
		await phone.record({ type: 'review', card: 'c', rating: 3 });
		const wrong = await phone.record({ type: 'review', card: 'c', rating: 1 });
		await phone.record({ type: 'undo', card: 'c', undoes: wrong.id });
		await phone.record({ type: 'review', card: 'c', rating: 4 });
		const laptop = store(adapter, 'laptop');
		await laptop.load();
		for (const s of [phone, laptop]) expect(s.get('c')?.reviews.map((r) => r.rating)).toEqual([3, 4]);
		expect(await phone.refresh()).toBe(false);
	});

	it('catches up later if the logs could not be read right after it', async () => {
		const adapter = new MemoryAdapter();
		const s = store(adapter, 'phone');
		await s.load();
		const wrong = await s.record({ type: 'review', card: 'c', rating: 1 });
		const read = adapter.read.bind(adapter);
		adapter.read = () => Promise.reject(new Error('busy'));
		await expect(s.record({ type: 'undo', card: 'c', undoes: wrong.id })).rejects.toThrow('busy');
		adapter.read = read;
		await s.refresh();
		expect(s.get('c')?.reviews ?? []).toEqual([]);
	});
});

describe('getDeviceId', () => {
	it('creates an ID once and reuses it', () => {
		const storage = new Map<string, unknown>();
		const load = (k: string) => storage.get(k);
		const save = (k: string, v: string) => void storage.set(k, v);
		const first = getDeviceId(load, save);
		expect(first).toMatch(/^[a-z0-9]{12}$/);
		expect(storage.get(DEVICE_ID_KEY)).toBe(first);
		expect(getDeviceId(load, save)).toBe(first);
	});

	it('replaces an invalid stored ID', () => {
		const storage = new Map<string, unknown>([[DEVICE_ID_KEY, '../../etc']]);
		const id = getDeviceId(
			(k) => storage.get(k),
			(k, v) => void storage.set(k, v),
		);
		expect(id).toMatch(/^[a-z0-9]{12}$/);
	});
});
