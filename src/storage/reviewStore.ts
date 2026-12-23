import { LOG_FORMAT_VERSION, LogEvent, NewLogEvent, parseLog, serializeEvent } from './events';
import { applyEvent, CardHistory, compareEvents, EventOrder, replay, ReviewState } from './replay';

/** The part of Obsidian's DataAdapter the store uses, so tests can supply a fake. */
export interface StorageAdapter {
	exists(path: string): Promise<boolean>;
	read(path: string): Promise<string>;
	write(path: string, data: string): Promise<void>;
	append(path: string, data: string): Promise<void>;
	mkdir(path: string): Promise<void>;
	list(path: string): Promise<{ files: string[]; folders: string[] }>;
	stat(path: string): Promise<{ size: number; mtime: number } | null>;
}

/** Size and modified time of each log file, to tell when a log changed. */
type Fingerprint = Record<string, string>;

interface CacheFile {
	v: number;
	device: string;
	fingerprint: Fingerprint;
	last: EventOrder | null;
	cards: [string, CardHistory][];
}

/** 2 added the logged due date to each review. */
const CACHE_VERSION = 2;

function sameFingerprint(a: Fingerprint, b: Fingerprint): boolean {
	const keys = Object.keys(a);
	return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}

function baseName(path: string): string {
	const name = path.slice(path.lastIndexOf('/') + 1);
	return name.replace(/\.jsonl$/, '');
}

/**
 * Review history for every card, from the per-device logs in the plugin
 * folder:
 *
 * - `reviews/<device-id>.jsonl`: one per device. A device appends only to its
 *   own file and never writes another's, so sync tools never see two devices
 *   edit the same file.
 * - `cache/<device-id>.json`: this device's replayed state, used to start
 *   fast when no log changed. It can be deleted at any time and is rebuilt.
 */
export class ReviewStore {
	private state: ReviewState = new Map();
	private fingerprint: Fingerprint = {};
	private last: EventOrder | null = null;
	private seq = 0;
	private checkedOwnLog = false;
	/** Lines that could not be read in the last full replay. */
	skippedLines = 0;

	constructor(
		private readonly adapter: StorageAdapter,
		private readonly pluginDir: string,
		readonly deviceId: string,
		private readonly clock: () => number = () => Date.now(),
		private readonly random: () => number = Math.random,
	) {}

	get reviewsDir(): string {
		return `${this.pluginDir}/reviews`;
	}

	get logPath(): string {
		return `${this.reviewsDir}/${this.deviceId}.jsonl`;
	}

	get cachePath(): string {
		return `${this.pluginDir}/cache/${this.deviceId}.json`;
	}

	/** History of one card side, by its key. */
	get(key: string): CardHistory | undefined {
		return this.state.get(key);
	}

	/** All card sides that have any history. */
	keys(): string[] {
		return [...this.state.keys()];
	}

	/** Loads state from the cache when no log changed since it was written, or else replays the logs. */
	async load(): Promise<'cache' | 'replay'> {
		const fingerprint = await this.readFingerprint();
		const cache = await this.readCache();
		if (cache && sameFingerprint(cache.fingerprint, fingerprint)) {
			this.state = new Map(cache.cards);
			this.fingerprint = fingerprint;
			this.last = cache.last;
			return 'cache';
		}
		await this.rebuild(fingerprint);
		return 'replay';
	}

	/** Checks whether any log changed (for example, another device's synced in) and replays if so. */
	async refresh(): Promise<boolean> {
		const fingerprint = await this.readFingerprint();
		if (sameFingerprint(fingerprint, this.fingerprint)) return false;
		await this.rebuild(fingerprint);
		return true;
	}

	/** Replays every device's log from scratch and rewrites the cache. */
	async rebuild(fingerprint?: Fingerprint): Promise<void> {
		const fp = fingerprint ?? (await this.readFingerprint());
		const logs: LogEvent[][] = [];
		let skipped = 0;
		for (const path of Object.keys(fp)) {
			const parsed = parseLog(await this.adapter.read(path), baseName(path));
			logs.push(parsed.events);
			skipped += parsed.skipped;
		}
		this.state = replay(logs);
		this.skippedLines = skipped;
		this.fingerprint = fp;
		this.last = null;
		for (const log of logs) {
			for (const e of log) {
				if (!this.last || compareEvents(e, this.last) > 0) this.last = { t: e.t, device: e.device, id: e.id };
			}
		}
		await this.saveCache();
	}

	/** Appends an event to this device's log and applies it. */
	async record(input: NewLogEvent, t = this.clock()): Promise<LogEvent> {
		const meta = {
			v: LOG_FORMAT_VERSION,
			id: `${t.toString(36)}-${(this.seq++).toString(36)}${Math.floor(this.random() * 36 ** 4).toString(36)}`,
			device: this.deviceId,
			t,
		};
		const event: LogEvent = input.type === 'review' ? { ...meta, ...input } : { ...meta, ...input, type: input.type };

		await this.ensureFolder(this.reviewsDir);
		const prefix = await this.ownLogNeedsNewline();
		await this.adapter.append(this.logPath, `${prefix}${serializeEvent(event)}\n`);

		const stat = await this.adapter.stat(this.logPath);
		if (!this.last || compareEvents(event, this.last) >= 0) {
			applyEvent(this.state, event);
			this.last = { t: event.t, device: event.device, id: event.id };
			if (stat) this.fingerprint[this.logPath] = `${stat.size}:${stat.mtime}`;
		} else {
			// This device's clock is behind an event already applied: replay so
			// the order stays the same on every device.
			await this.rebuild();
		}
		return event;
	}

	/** Writes the cache. Safe to skip: a missing or stale cache only means a slower start. */
	async saveCache(): Promise<void> {
		const cache: CacheFile = {
			v: CACHE_VERSION,
			device: this.deviceId,
			fingerprint: this.fingerprint,
			last: this.last,
			cards: [...this.state.entries()],
		};
		await this.ensureFolder(`${this.pluginDir}/cache`);
		await this.adapter.write(this.cachePath, JSON.stringify(cache));
	}

	private async readFingerprint(): Promise<Fingerprint> {
		const fp: Fingerprint = {};
		if (!(await this.adapter.exists(this.reviewsDir))) return fp;
		const listed = await this.adapter.list(this.reviewsDir);
		for (const path of listed.files.filter((f) => f.endsWith('.jsonl')).sort()) {
			const stat = await this.adapter.stat(path);
			if (stat) fp[path] = `${stat.size}:${stat.mtime}`;
		}
		return fp;
	}

	private async readCache(): Promise<CacheFile | null> {
		try {
			if (!(await this.adapter.exists(this.cachePath))) return null;
			const raw = JSON.parse(await this.adapter.read(this.cachePath)) as Partial<CacheFile>;
			if (raw.v !== CACHE_VERSION || raw.device !== this.deviceId) return null;
			if (!raw.fingerprint || !Array.isArray(raw.cards)) return null;
			return raw as CacheFile;
		} catch {
			// A corrupt cache is not an error: replay the logs instead.
			return null;
		}
	}

	/** True once per session if a crash left this device's log without a final newline. */
	private async ownLogNeedsNewline(): Promise<string> {
		if (this.checkedOwnLog) return '';
		this.checkedOwnLog = true;
		if (!(await this.adapter.exists(this.logPath))) return '';
		const text = await this.adapter.read(this.logPath);
		return text.length > 0 && !text.endsWith('\n') ? '\n' : '';
	}

	private async ensureFolder(path: string): Promise<void> {
		if (!(await this.adapter.exists(path))) await this.adapter.mkdir(path);
	}
}
