import { StorageAdapter } from '../../src/storage/reviewStore';

/** In-memory stand-in for Obsidian's DataAdapter. Each write bumps a fake clock for mtime. */
export class MemoryAdapter implements StorageAdapter {
	files = new Map<string, { data: string; mtime: number }>();
	folders = new Set<string>();
	private tick = 0;

	exists(path: string): Promise<boolean> {
		const inside = [...this.files.keys()].some((p) => p.startsWith(`${path}/`));
		return Promise.resolve(this.files.has(path) || this.folders.has(path) || inside);
	}
	read(path: string): Promise<string> {
		const file = this.files.get(path);
		if (!file) return Promise.reject(new Error(`no file ${path}`));
		return Promise.resolve(file.data);
	}
	write(path: string, data: string): Promise<void> {
		this.files.set(path, { data, mtime: ++this.tick });
		return Promise.resolve();
	}
	append(path: string, data: string): Promise<void> {
		const old = this.files.get(path)?.data ?? '';
		return this.write(path, old + data);
	}
	mkdir(path: string): Promise<void> {
		this.folders.add(path);
		return Promise.resolve();
	}
	list(path: string): Promise<{ files: string[]; folders: string[] }> {
		const prefix = `${path}/`;
		const direct = (p: string) => p.startsWith(prefix) && !p.slice(prefix.length).includes('/');
		return Promise.resolve({
			files: [...this.files.keys()].filter(direct),
			folders: [...this.folders].filter(direct),
		});
	}
	stat(path: string): Promise<{ size: number; mtime: number } | null> {
		const file = this.files.get(path);
		return Promise.resolve(file ? { size: new TextEncoder().encode(file.data).length, mtime: file.mtime } : null);
	}

	/** Paths of the files that Obsidian would list, which leaves out hidden folders. */
	vaultFiles(): string[] {
		return [...this.files.keys()].filter((path) => !path.startsWith('.'));
	}
	/** Moves or renames a folder, as the user can in the file explorer. */
	moveFolder(from: string, to: string): void {
		for (const [path, file] of [...this.files]) {
			if (!path.startsWith(`${from}/`)) continue;
			this.files.delete(path);
			this.files.set(to + path.slice(from.length), file);
		}
		this.folders.delete(from);
		this.folders.add(to);
	}
	deleteFolder(folder: string): void {
		for (const path of [...this.files.keys()]) if (path.startsWith(`${folder}/`)) this.files.delete(path);
		this.folders.delete(folder);
	}
}
