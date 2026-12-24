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
	/** The card that owns each block ID. */
	private owners = new Map<string, IndexedCard>();

	setNote(path: string, cards: IndexedCard[]): void {
		// Keep the IDs this note still has, so re-indexing a note never hands
		// its IDs to a copy elsewhere.
		const keep = new Set(cards.map((c) => c.blockId).filter((id): id is string => id !== null));
		this.release(path, keep);
		this.byPath.set(path, cards);
		// Backwards, so that the first of two cards with the same ID gets it.
		for (const card of [...cards].reverse()) {
			if (card.blockId && !this.isTakenElsewhere(card.blockId, path)) this.owners.set(card.blockId, card);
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
		const moved = cards.map((card) => {
			const copy = { ...card, path: newPath };
			if (card.blockId && this.owners.get(card.blockId) === card) this.owners.set(card.blockId, copy);
			return copy;
		});
		this.byPath.set(newPath, moved);
	}

	clear(): void {
		this.byPath.clear();
		this.owners.clear();
	}

	/** True when a note other than `path` owns `id`. */
	isTakenElsewhere(id: string, path: string): boolean {
		const owner = this.owners.get(id);
		return owner !== undefined && owner.path !== path;
	}

	/** Any ID that exists anywhere in the index, for generating new ones. */
	hasId(id: string): boolean {
		return this.owners.has(id);
	}

	/** The card that owns `blockId`. */
	get(blockId: string): IndexedCard | undefined {
		return this.owners.get(blockId);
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

	/** Every card side that can be scheduled. Copies and cards with no ID cannot, until they get an ID of their own. */
	*sides(): IterableIterator<{ key: string; card: IndexedCard }> {
		for (const card of this.allCards()) {
			if (this.needsId(card)) continue;
			for (const { key } of cardSides(card)) yield { key, card };
		}
	}

	/** Cards that need an ID written: none yet, or a copy of another card's ID. */
	needsId(card: IndexedCard): boolean {
		return !card.blockId || this.owners.get(card.blockId) !== card;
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
		const freed = new Set<string>();
		for (const card of this.byPath.get(path) ?? []) {
			if (card.blockId && !keep.has(card.blockId) && this.owners.get(card.blockId) === card) {
				this.owners.delete(card.blockId);
				freed.add(card.blockId);
			}
		}
		if (freed.size === 0) return;
		for (const [other, cards] of this.byPath) {
			if (other === path) continue;
			for (const card of cards) {
				if (card.blockId && freed.delete(card.blockId)) this.owners.set(card.blockId, card);
			}
		}
	}
}
