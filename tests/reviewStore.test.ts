import { describe, expect, it } from 'vitest';
import { getDeviceId, DEVICE_ID_KEY } from '../src/storage/deviceId';
import { serializeEvent } from '../src/storage/events';
import { ReviewStore } from '../src/storage/reviewStore';
import { MemoryAdapter } from './mocks/memoryAdapter';

const DIR = '.obsidian/plugins/spaced-recall';

function store(adapter: MemoryAdapter, device: string, start = 1000) {
	let now = start;
	const clock = () => (now += 10);
	return new ReviewStore(adapter, DIR, device, clock, () => 0.5);
}

describe('ReviewStore', () => {
	it('appends to this device’s own log only', async () => {
		const adapter = new MemoryAdapter();
		const s = store(adapter, 'phone');
		await s.load();
		await s.record({ type: 'review', card: 'abc', rating: 3, durationMs: 900 });
		await s.record({ type: 'suspend', card: 'abc' });
		const logs = [...adapter.files.keys()].filter((p) => p.endsWith('.jsonl'));
		expect(logs).toEqual([`${DIR}/reviews/phone.jsonl`]);
		const lines = (await adapter.read(`${DIR}/reviews/phone.jsonl`)).split('\n');
		expect(lines).toHaveLength(3);
		expect(lines[2]).toBe('');
		expect(JSON.parse(lines[0] ?? '')).toMatchObject({ v: 1, device: 'phone', card: 'abc', type: 'review', rating: 3, durationMs: 900 });
		expect(s.get('abc')).toMatchObject({ suspended: true, reviews: [{ rating: 3 }] });
	});

	it('gives each event a unique id', async () => {
		const adapter = new MemoryAdapter();
		const s = new ReviewStore(adapter, DIR, 'd', () => 5, () => 0);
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
		const other = { v: 1, id: 'x1', device: 'laptop', t: 1, card: 'c', type: 'review' as const, rating: 1 as const };
		await adapter.write(`${DIR}/reviews/laptop.jsonl`, `${serializeEvent(other)}\n`);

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
		const good = { v: 1, id: 'a', device: 'phone', t: 1, card: 'c', type: 'review' as const, rating: 3 as const };
		await adapter.write(`${DIR}/reviews/phone.jsonl`, `${serializeEvent(good)}\n{"id":"b","t":`);
		const s = store(adapter, 'phone');
		await s.load();
		expect(s.skippedLines).toBe(1);
		await s.record({ type: 'review', card: 'c', rating: 2 });
		await s.rebuild();
		expect(s.skippedLines).toBe(1);
		expect(s.get('c')?.reviews.map((r) => r.rating)).toEqual([3, 2]);
	});

	it('ignores files that are not logs', async () => {
		const adapter = new MemoryAdapter();
		await adapter.write(`${DIR}/reviews/notes.txt`, 'hello');
		const s = store(adapter, 'phone');
		await s.load();
		expect(s.keys()).toEqual([]);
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
