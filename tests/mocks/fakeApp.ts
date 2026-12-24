import { TFile } from 'obsidian';
import { MemoryAdapter } from './memoryAdapter';

// main.ts uses window.setInterval, which Node does not have under that name.
(globalThis as { window?: unknown }).window ??= globalThis;

type Handler = (...args: unknown[]) => unknown;

class Events {
	private handlers = new Map<string, Set<Handler>>();
	on(name: string, fn: Handler) {
		const set = this.handlers.get(name) ?? new Set<Handler>();
		set.add(fn);
		this.handlers.set(name, set);
		return { off: () => set.delete(fn) };
	}
	trigger(name: string, ...args: unknown[]): void {
		for (const fn of this.handlers.get(name) ?? []) fn(...args);
	}
	count(name: string): number {
		return this.handlers.get(name)?.size ?? 0;
	}
}

interface FakeCache {
	tags: { tag: string; position: { start: { line: number } } }[];
	frontmatter?: Record<string, unknown>;
}

/** Reads `tags:` and simple `key: value` lines from front matter, plus inline #tags with their lines. */
function fakeParse(text: string): FakeCache {
	const cache: FakeCache = { tags: [] };
	const fm = /^---\n([\s\S]*?)\n---/.exec(text);
	if (fm?.[1]) {
		cache.frontmatter = {};
		for (const line of fm[1].split('\n')) {
			const m = /^([\w-]+):\s*(.*)$/.exec(line);
			if (!m?.[1]) continue;
			const value = m[2] ?? '';
			cache.frontmatter[m[1]] = m[1] === 'tags' ? value.replace(/[[\]]/g, '').split(',').map((t) => t.trim()).filter(Boolean) : value;
		}
	}
	text.split('\n').forEach((body, line) => {
		for (const m of body.matchAll(/(?:^|\s)(#[A-Za-z][\w/-]*)/g)) if (m[1]) cache.tags.push({ tag: m[1], position: { start: { line } } });
	});
	return cache;
}

/** The mock TFile takes a path. The real typings have no constructor arguments. */
function newFile(path: string): TFile {
	return new (TFile as unknown as new (path: string) => TFile)(path);
}

/** A small in-memory vault with the events and methods the plugin uses. Notes are in `files`, the rest in `adapter`. */
export class FakeApp {
	files = new Map<string, { file: TFile; text: string }>();
	adapter = new MemoryAdapter();
	local = new Map<string, unknown>();
	activePath: string | null = null;
	writes = 0;

	vaultEvents = new Events();
	metaEvents = new Events();
	workspaceEvents = new Events();

	vault = {
		configDir: '.obsidian',
		adapter: this.adapter,
		on: (name: string, fn: Handler) => this.vaultEvents.on(name, fn),
		getMarkdownFiles: () => [...this.files.values()].map((f) => f.file).filter((f) => f.extension === 'md'),
		getFiles: () => [...[...this.files.values()].map((f) => f.file), ...this.adapter.vaultFiles().map(newFile)],
		cachedRead: (file: TFile) => Promise.resolve(this.files.get(file.path)?.text ?? ''),
		getAbstractFileByPath: (path: string) => this.files.get(path)?.file ?? null,
		process: (file: TFile, fn: (data: string) => string) => {
			const next = fn(this.files.get(file.path)?.text ?? '');
			this.setText(file.path, next);
			return Promise.resolve(next);
		},
	};

	metadataCache = {
		on: (name: string, fn: Handler) => this.metaEvents.on(name, fn),
		getFileCache: (file: TFile) => {
			const entry = this.files.get(file.path);
			return entry ? fakeParse(entry.text) : null;
		},
	};

	workspace = {
		on: (name: string, fn: Handler) => this.workspaceEvents.on(name, fn),
		onLayoutReady: (fn: () => void) => fn(),
		getLeavesOfType: () => [],
		getActiveFile: () => (this.activePath ? (this.files.get(this.activePath)?.file ?? null) : null),
	};

	fileManager = {
		processFrontMatter: (file: TFile, fn: (fm: Record<string, unknown>) => void) => {
			const text = this.files.get(file.path)?.text ?? '';
			const fm: Record<string, unknown> = {};
			fn(fm);
			const extra = Object.entries(fm).map(([k, v]) => `${k}: ${String(v)}`).join('\n');
			const next = text.startsWith('---\n') ? text.replace('---\n', `---\n${extra}\n`) : `---\n${extra}\n---\n${text}`;
			this.setText(file.path, next);
			return Promise.resolve();
		},
	};

	loadLocalStorage = (key: string) => this.local.get(key) ?? null;
	saveLocalStorage = (key: string, value: unknown) => {
		this.local.set(key, value);
	};

	/** Adds a note without firing events, as if it existed before the plugin loaded. */
	addNote(path: string, text: string, ctime = 0): TFile {
		const file = newFile(path);
		file.stat.ctime = ctime;
		this.files.set(path, { file, text });
		return file;
	}

	/** Changes a note and fires the events Obsidian would. */
	setText(path: string, text: string): void {
		const entry = this.files.get(path);
		const file = entry?.file ?? this.addNote(path, text);
		this.files.set(path, { file, text });
		this.writes++;
		this.vaultEvents.trigger('modify', file);
		this.metaEvents.trigger('changed', file, text, fakeParse(text));
	}

	rename(oldPath: string, newPath: string): void {
		const entry = this.files.get(oldPath);
		if (!entry) return;
		this.files.delete(oldPath);
		entry.file.path = newPath;
		this.files.set(newPath, entry);
		this.vaultEvents.trigger('rename', entry.file, oldPath);
	}

	remove(path: string): void {
		const entry = this.files.get(path);
		if (!entry) return;
		this.files.delete(path);
		this.vaultEvents.trigger('delete', entry.file);
	}

	/** Adds a file other than a note, as a sync tool would. */
	async syncIn(path: string, text: string): Promise<void> {
		await this.adapter.write(path, text);
		this.vaultEvents.trigger('create', newFile(path));
	}

	/** Deletes a folder that holds no notes, as the user can in the file explorer. */
	removeFolder(folder: string): void {
		const paths = this.adapter.vaultFiles().filter((path) => path.startsWith(`${folder}/`));
		this.adapter.deleteFolder(folder);
		for (const path of paths) this.vaultEvents.trigger('delete', newFile(path));
	}

	open(path: string | null): void {
		this.activePath = path;
		this.workspaceEvents.trigger('file-open', path ? this.files.get(path)?.file ?? null : null);
		this.workspaceEvents.trigger('active-leaf-change', null);
	}

	text(path: string): string {
		return this.files.get(path)?.text ?? '';
	}
}
