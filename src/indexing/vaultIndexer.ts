import { App, CachedMetadata, Component, parseFrontMatterTags, TAbstractFile, TFile } from 'obsidian';
import { assignBlockIds, uniqueBlockId } from '../cards/blockIds';
import { CardIndex } from '../cards/cardIndex';
import { indexNote, NOTE_ID_KEY, NoteInfo, NoteTag, parserOptions } from '../cards/noteCards';
import type { IndexedCard } from '../cards/types';
import { SpacedRecallSettings } from '../settings';

function isMarkdown(file: TAbstractFile | null): file is TFile {
	return file instanceof TFile && file.extension === 'md';
}

function tagsIn(cache: CachedMetadata | null): NoteTag[] {
	const inFrontMatter = parseFrontMatterTags(cache?.frontmatter ?? null) ?? [];
	const inText = cache?.tags ?? [];
	return [
		...inFrontMatter.map((tag) => ({ tag, line: null })),
		...inText.map(({ tag, position }) => ({ tag, line: position.start.line })),
	];
}

/**
 * Keeps the card index in step with the vault, and writes block IDs into notes.
 *
 * IDs are written automatically only to notes opened on this device, and only
 * once the note is no longer the active one, so typing is never interrupted
 * and two devices never race to give the same card different IDs. The
 * commands write IDs on demand.
 */
export class VaultIndexer extends Component {
	/** Notes opened on this device in this session. */
	private touched = new Set<string>();
	/** Touched notes with cards that still need an ID. */
	private pending = new Set<string>();
	private ready = false;
	private listeners = new Set<() => void>();
	private markIndexed: () => void = () => {};
	/** Resolves once every note has been indexed for the first time. */
	readonly whenIndexed = new Promise<void>((resolve) => (this.markIndexed = resolve));

	constructor(
		private readonly app: App,
		readonly index: CardIndex,
		private readonly settings: () => SpacedRecallSettings,
	) {
		super();
	}

	onload(): void {
		const { vault, metadataCache, workspace } = this.app;
		// 'changed' fires after a modified note is parsed, so its tags and
		// front matter are current.
		this.registerEvent(
			metadataCache.on('changed', (file, data, cache) => {
				if (!this.ready || !isMarkdown(file)) return;
				this.indexText(file, data, cache);
				this.notify();
			}),
		);
		this.registerEvent(
			vault.on('rename', (file, oldPath) => {
				if (!this.ready) return;
				this.index.renameNote(oldPath, file.path);
				this.retarget(oldPath, file.path);
				this.notify();
				if (isMarkdown(file)) void this.reindexMoved(file);
			}),
		);
		this.registerEvent(
			vault.on('delete', (file) => {
				this.index.removeNote(file.path);
				this.pending.delete(file.path);
				this.touched.delete(file.path);
				this.notify();
			}),
		);
		this.registerEvent(
			workspace.on('file-open', (file) => {
				if (file) this.touched.add(file.path);
				void this.flushPending();
			}),
		);
		this.registerEvent(workspace.on('active-leaf-change', () => void this.flushPending()));
		workspace.onLayoutReady(() => void this.indexAll());
	}

	/** Indexes every Markdown note, oldest first so an original keeps its IDs over later copies. */
	async indexAll(): Promise<void> {
		this.index.clear();
		const files = this.app.vault.getMarkdownFiles().sort((a, b) => a.stat.ctime - b.stat.ctime);
		for (const file of files) {
			const text = await this.app.vault.cachedRead(file);
			this.indexText(file, text, this.app.metadataCache.getFileCache(file));
		}
		this.ready = true;
		const active = this.app.workspace.getActiveFile();
		if (active) this.touched.add(active.path);
		this.markIndexed();
		this.notify();
	}

	/** Calls `listener` after each change to the index. Returns a function that stops it. */
	onUpdate(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	/** Writes the IDs that are waiting for the user to leave a note, for when they start a review instead. */
	async writePendingIds(): Promise<void> {
		await this.flushPending(true);
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}

	/** Writes missing IDs into one note, and puts right those that are copies or misplaced. Returns how many are new. */
	async writeIds(file: TFile): Promise<number> {
		await this.whenIndexed;
		const { path } = file;
		let written = 0;
		await this.app.vault.process(file, (data) => {
			const result = assignBlockIds(data, parserOptions(this.settings()), {
				isTakenElsewhere: (id) => this.index.isTakenElsewhere(id, path),
			});
			written = result.assigned.length;
			return result.text;
		});

		const noteCard = this.index.cardsIn(path).find((card) => card.format === 'note');
		if (noteCard && this.index.needsId(noteCard)) {
			const id = uniqueBlockId((candidate) => this.index.hasId(candidate));
			await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
				fm[NOTE_ID_KEY] = id;
			});
			written++;
		}
		this.pending.delete(path);
		return written;
	}

	/** Writes IDs into every note whose cards need them. Returns notes changed and IDs written. */
	async writeIdsEverywhere(): Promise<{ notes: number; ids: number }> {
		let notes = 0;
		let ids = 0;
		for (const path of this.index.paths()) {
			if (!this.hasIdsToWrite(this.index.cardsIn(path))) continue;
			const file = this.app.vault.getAbstractFileByPath(path);
			if (!isMarkdown(file)) continue;
			const n = await this.writeIds(file);
			if (n > 0) {
				notes++;
				ids += n;
			}
		}
		return { notes, ids };
	}

	private hasIdsToWrite(cards: IndexedCard[]): boolean {
		return cards.some((card) => card.misplacedId || this.index.needsId(card));
	}

	/** Reads a moved note again: its name is the question of a whole-note card, and its folder can be a deck. */
	private async reindexMoved(file: TFile): Promise<void> {
		try {
			const text = await this.app.vault.cachedRead(file);
			// It may have been deleted while it was read.
			if (this.app.vault.getAbstractFileByPath(file.path) !== file) return;
			this.indexText(file, text, this.app.metadataCache.getFileCache(file));
			this.notify();
		} catch (error) {
			console.error(`Spaced Recall: could not read ${file.path}`, error);
		}
	}

	private indexText(file: TFile, text: string, cache: CachedMetadata | null): void {
		const note: NoteInfo = {
			path: file.path,
			title: file.basename,
			tags: tagsIn(cache),
			frontmatter: cache?.frontmatter ?? null,
			editedAt: file.stat.mtime,
		};
		const cards = indexNote(text, note, this.settings());
		if (cards.length === 0) this.index.removeNote(file.path);
		else this.index.setNote(file.path, cards);

		if (this.settings().autoWriteIds && this.touched.has(file.path) && this.hasIdsToWrite(cards)) {
			this.pending.add(file.path);
			if (this.app.workspace.getActiveFile()?.path !== file.path) void this.flushPending();
		} else {
			this.pending.delete(file.path);
		}
	}

	/** Writes IDs into pending notes, leaving out the active one unless told otherwise. */
	private async flushPending(includeActive = false): Promise<void> {
		if (!this.settings().autoWriteIds) return;
		const active = this.app.workspace.getActiveFile()?.path;
		for (const path of [...this.pending]) {
			if (path === active && !includeActive) continue;
			this.pending.delete(path);
			const file = this.app.vault.getAbstractFileByPath(path);
			if (!isMarkdown(file)) continue;
			try {
				await this.writeIds(file);
			} catch (error) {
				console.error(`Spaced Recall: could not write card IDs to ${path}`, error);
			}
		}
	}

	private retarget(oldPath: string, newPath: string): void {
		for (const set of [this.touched, this.pending]) {
			if (set.delete(oldPath)) set.add(newPath);
		}
	}
}
