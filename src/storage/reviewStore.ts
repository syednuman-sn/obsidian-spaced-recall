import { folderOf } from '../cards/decks';
import { Listeners } from '../utils/listeners';
import { LOG_FORMAT_VERSION, LogEvent, NewLogEvent, parseLog, serializeEvent } from './events';
import { logDevice, ownLog } from './logFiles';
import { applyEvent, CardHistory, compareEvents, eventKey, EventOrder, mergeLogs, replay, ReviewState } from './replay';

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
	events: number;
	cards: [string, CardHistory][];
}

/** 2 added the logged due date to each review, 3 the number of events. */
const CACHE_VERSION = 3;

function sameFingerprint(a: Fingerprint, b: Fingerprint): boolean {
	const keys = Object.keys(a);
	return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}

/**
 * Review history for every card, from one log per device in the vault. A
 * device appends only to its own log and never writes another's, so sync tools
 * never see two devices edit the same file.
 *
 * The plugin folder holds a cache of this device's replayed state, used to
 * start fast when no log changed. It can be deleted at any time and is
 * rebuilt.
 */
export class ReviewStore {
	private state: ReviewState = new Map();
	private fingerprint: Fingerprint = {};
	private last: EventOrder | null = null;
	/** How many events the logs hold. */
	private events = 0;
	private seq = 0;
	/** True once this device's log is sure to end with a newline. */
	private isWhole = false;
	private busy: Promise<unknown> = Promise.resolve();
	private readonly listeners = new Listeners();
	/** Lines that could not be read in the last full replay. */
	skippedLines = 0;
	/** How many events that replay lacked. Logs only grow, so if there are any, a log was deleted or cut short. */
	missing = 0;

	constructor(
		private readonly adapter: StorageAdapter,
		/** The paths of all files in the vault. */
		private readonly vaultFiles: () => string[],
		private readonly pluginDir: string,
		readonly deviceId: string,
		private readonly clock: () => number = () => Date.now(),
		private readonly random: () => number = Math.random,
	) {}

	/** The folder that this device's log is in, or will be once there is something to log. */
	get folder(): string {
		return folderOf(this.logPath);
	}

	get cachePath(): string {
		return `${this.pluginDir}/cache/${this.deviceId}.json`;
	}

	/** History of one card side, by its key. */
	get(key: string): CardHistory | undefined {
		return this.state.get(key);
	}

	/** Histories of all card sides that have any, also of cards deleted since. */
	histories(): CardHistory[] {
		return [...this.state.values()];
	}

	/** Calls `listener` after each change to the history. Returns a function that stops it. */
	onUpdate(listener: () => void): () => void {
		return this.listeners.add(listener);
	}

	/** Loads state from the cache when no log changed since it was written, or else replays the logs. */
	load(): Promise<'cache' | 'replay'> {
		return this.inTurn(async () => {
			const fingerprint = await this.readFingerprint();
			const cache = await this.readCache();
			this.events = cache?.events ?? 0;
			if (cache && sameFingerprint(cache.fingerprint, fingerprint)) {
				this.state = new Map(cache.cards);
				this.fingerprint = fingerprint;
				this.last = cache.last;
				return 'cache';
			}
			await this.replayLogs(fingerprint);
			return 'replay';
		});
	}

	/** Checks whether any log changed (for example, another device's synced in) and replays if so. */
	refresh(): Promise<boolean> {
		return this.inTurn(async () => {
			const fingerprint = await this.readFingerprint();
			if (sameFingerprint(fingerprint, this.fingerprint)) return false;
			await this.replayLogs(fingerprint);
			this.listeners.notify();
			return true;
		});
	}

	/** Replays every device's log from scratch and rewrites the cache. */
	rebuild(): Promise<void> {
		return this.inTurn(async () => {
			await this.replayLogs(await this.readFingerprint());
			this.listeners.notify();
		});
	}

	/** Appends an event to this device's log and applies it. */
	record(input: NewLogEvent, t = this.clock()): Promise<LogEvent> {
		return this.inTurn(async () => {
			const meta = {
				v: LOG_FORMAT_VERSION,
				id: `${t.toString(36)}-${(this.seq++).toString(36)}${Math.floor(this.random() * 36 ** 4).toString(36)}`,
				device: this.deviceId,
				t,
			};
			const event: LogEvent = { ...meta, ...input };
			const written = await this.append([event]);
			if (event.type !== 'undo' && (!this.last || compareEvents(event, this.last) >= 0)) {
				applyEvent(this.state, event);
				this.last = { t: event.t, device: event.device, id: event.id };
				this.events++;
				Object.assign(this.fingerprint, written);
			} else {
				// An undo changes the past. So does an event from a clock that is
				// behind one already applied, as the order must be the same on
				// every device.
				await this.replayLogs(await this.readFingerprint());
			}
			this.listeners.notify();
			return event;
		});
	}

	/** Writes the cache. Safe to skip: a missing or stale cache only means a slower start. */
	async saveCache(): Promise<void> {
		const cache: CacheFile = {
			v: CACHE_VERSION,
			device: this.deviceId,
			fingerprint: this.fingerprint,
			last: this.last,
			events: this.events,
			cards: [...this.state.entries()],
		};
		await this.ensureFolder(`${this.pluginDir}/cache`);
		await this.adapter.write(this.cachePath, JSON.stringify(cache));
	}

	/** Runs one task after the other. A replay must not read a log while a review is being added to it. */
	private inTurn<T>(task: () => Promise<T>): Promise<T> {
		const run = this.busy.then(task);
		this.busy = run.catch(() => undefined);
		return run;
	}

	private async replayLogs(fingerprint: Fingerprint): Promise<void> {
		const logs: LogEvent[][] = [];
		const oldLogs: LogEvent[][] = [];
		let skipped = 0;
		for (const path of Object.keys(fingerprint)) {
			const device = logDevice(path);
			const parsed = parseLog(await this.adapter.read(path), device ?? '');
			(device === null ? oldLogs : logs).push(parsed.events);
			skipped += parsed.skipped;
		}
		const events = mergeLogs([...logs, ...oldLogs]);
		const last = events[events.length - 1];
		this.state = replay(events);
		this.last = last ? { t: last.t, device: last.device, id: last.id } : null;
		this.missing = Math.max(0, this.events - events.length);
		this.events = events.length;
		this.skippedLines = skipped;

		const known = new Set(logs.flat().map(eventKey));
		const toCopy = events.filter((event) => !known.has(eventKey(event)));
		// If this fails, the fingerprint stays as it was, so the next refresh tries again.
		this.fingerprint = toCopy.length > 0 ? { ...fingerprint, ...(await this.append(toCopy)) } : fingerprint;
		await this.saveCache();
	}

	/** This device's log. The user may have moved it since it was last used. */
	private get logPath(): string {
		return ownLog(this.findLogs(), this.deviceId, (path) => parseInt(this.fingerprint[path] ?? '0', 10));
	}

	private findLogs(): string[] {
		return this.vaultFiles().filter((path) => logDevice(path) !== null).sort();
	}

	/**
	 * Logs in the plugin folder, where older versions kept them. Obsidian
	 * deletes that folder with the plugin, so what is only in there gets
	 * copied. The old logs stay, for a device that still has such a version.
	 */
	private async findOldLogs(): Promise<string[]> {
		const folder = `${this.pluginDir}/reviews`;
		if (!(await this.adapter.exists(folder))) return [];
		return (await this.adapter.list(folder)).files.filter((path) => path.endsWith('.jsonl')).sort();
	}

	private async readFingerprint(): Promise<Fingerprint> {
		return this.fingerprintOf([...this.findLogs(), ...(await this.findOldLogs())]);
	}

	private async fingerprintOf(paths: string[]): Promise<Fingerprint> {
		const fp: Fingerprint = {};
		for (const path of paths) {
			const stat = await this.adapter.stat(path);
			if (stat) fp[path] = `${stat.size}:${stat.mtime}`;
		}
		return fp;
	}

	/** Adds events to this device's log. Returns its new fingerprint. */
	private async append(events: LogEvent[]): Promise<Fingerprint> {
		const path = this.logPath;
		await this.ensureFolder(folderOf(path));
		const lines = events.map((event) => `${serializeEvent(event)}\n`).join('');
		const start = this.isWhole || (await this.endsWithNewline(path)) ? '' : '\n';
		this.isWhole = false;
		await this.adapter.append(path, start + lines);
		this.isWhole = true;
		return this.fingerprintOf([path]);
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

	/** False if a crash or a full disk left half a line at the end of a log. */
	private async endsWithNewline(path: string): Promise<boolean> {
		if (!(await this.adapter.exists(path))) return true;
		const text = await this.adapter.read(path);
		return text === '' || text.endsWith('\n');
	}

	private async ensureFolder(path: string): Promise<void> {
		if (path !== '' && !(await this.adapter.exists(path))) await this.adapter.mkdir(path);
	}
}
