import { cardSides } from './blockIds';
import { IndexedCard } from './types';

export interface IndexStats {
	notes: number;
	cards: number;
	/** Cards that are reviewed in both directions. */
	twoWay: number;
	emptyAnswers: number;
	missingIds: number;
	duplicateIds: number;
}

/**
 * In-memory map of every card in the vault, updated one note at a time. It
 * also decides who owns a block ID when a note was copied: the note indexed
 * first keeps it, and the copy is reported as a duplicate so it gets a new ID.
 */
export class CardIndex {
	private byPath = new Map<string, IndexedCard[]>();
	private owner = new Map<string, string>();

	setNote(path: string, cards: IndexedCard[]): void {
		// Keep the IDs this note still has, so re-indexing a note never hands
		// its IDs to a copy elsewhere.
		const keep = new Set(cards.map((c) => c.blockId).filter((id): id is string => id !== null));
		this.release(path, keep);
		this.byPath.set(path, cards);
		for (const card of cards) {
			if (card.blockId && !this.owner.has(card.blockId)) this.owner.set(card.blockId, path);
		}
	}

	removeNote(path: string): void {
		this.release(path);
		this.byPath.delete(path);
	}

	renameNote(oldPath: string, newPath: string): void {
		const cards = this.byPath.get(oldPath);
		if (!cards) return;
		this.byPath.delete(oldPath);
		this.byPath.set(
			newPath,
			cards.map((c) => ({ ...c, path: newPath })),
		);
		for (const [id, owner] of this.owner) if (owner === oldPath) this.owner.set(id, newPath);
	}

	clear(): void {
		this.byPath.clear();
		this.owner.clear();
	}

	/** True when a note other than `path` owns `id`. */
	isTakenElsewhere(id: string, path: string): boolean {
		const owner = this.owner.get(id);
		return owner !== undefined && owner !== path;
	}

	/** Any ID that exists anywhere in the index, for generating new ones. */
	hasId(id: string): boolean {
		return this.owner.has(id);
	}

	/** The card that owns `blockId`. */
	get(blockId: string): IndexedCard | undefined {
		const path = this.owner.get(blockId);
		return path === undefined ? undefined : this.byPath.get(path)?.find((c) => c.blockId === blockId);
	}

	cardsIn(path: string): IndexedCard[] {
		return this.byPath.get(path) ?? [];
	}

	paths(): string[] {
		return [...this.byPath.keys()].filter((p) => (this.byPath.get(p)?.length ?? 0) > 0);
	}

	*allCards(): IterableIterator<IndexedCard> {
		for (const cards of this.byPath.values()) yield* cards;
	}

	/** Keys of every card side that can be scheduled: cards with their own ID, not copies. */
	*sideKeys(): IterableIterator<string> {
		for (const [path, cards] of this.byPath) {
			const seen = new Set<string>();
			for (const card of cards) {
				if (!card.blockId || seen.has(card.blockId) || this.owner.get(card.blockId) !== path) continue;
				seen.add(card.blockId);
				for (const side of cardSides(card)) yield side.key;
			}
		}
	}

	/** Cards that need an ID written: none yet, or a copy of another card's ID. */
	needsId(card: IndexedCard): boolean {
		if (!card.blockId) return true;
		if (this.owner.get(card.blockId) !== card.path) return true;
		// A second card with the same ID inside the owning note is a copy too.
		const first = this.byPath.get(card.path)?.find((c) => c.blockId === card.blockId);
		return first !== card;
	}

	stats(): IndexStats {
		const stats: IndexStats = { notes: this.paths().length, cards: 0, twoWay: 0, emptyAnswers: 0, missingIds: 0, duplicateIds: 0 };
		for (const card of this.allCards()) {
			stats.cards++;
			if (card.emptyAnswer) stats.emptyAnswers++;
			if (!card.blockId) stats.missingIds++;
			else if (this.needsId(card)) stats.duplicateIds++;
			else if (cardSides(card).length > 1) stats.twoWay++;
		}
		return stats;
	}

	/** Drops `path`'s claims (except `keep`) and hands each freed ID to another note that has it. */
	private release(path: string, keep: Set<string> = new Set()): void {
		const freed: string[] = [];
		for (const card of this.byPath.get(path) ?? []) {
			if (card.blockId && !keep.has(card.blockId) && this.owner.get(card.blockId) === path) {
				this.owner.delete(card.blockId);
				freed.push(card.blockId);
			}
		}
		for (const id of freed) {
			for (const [other, cards] of this.byPath) {
				if (other !== path && cards.some((c) => c.blockId === id)) {
					this.owner.set(id, other);
					break;
				}
			}
		}
	}
}
