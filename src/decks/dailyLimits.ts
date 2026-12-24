import type { DeckRef } from '../cards/types';
import { localDay } from '../scheduling/days';
import type { ReviewEntry } from '../storage/replay';
import { DeckSettings, deckSettings, DeckSettingsMap } from './deckRules';

export type LimitKind = keyof Pick<DeckSettings, 'newPerDay' | 'reviewsPerDay'>;

/** What a card that was answered today counts as, or null for one that was not. */
export function usedToday(reviews: readonly ReviewEntry[], now: number): LimitKind | null {
	const first = reviews[0];
	const last = reviews[reviews.length - 1];
	const today = localDay(now);
	if (!first || !last || localDay(last.t) < today) return null;
	return localDay(first.t) < today ? 'reviewsPerDay' : 'newPerDay';
}

/**
 * Shares out what is left of the decks' daily limits. A card counts against
 * all of its decks and the decks above them.
 */
export class DailyLimits {
	private readonly used = { newPerDay: new Map<string, number>(), reviewsPerDay: new Map<string, number>() };

	constructor(private readonly decks: DeckSettingsMap) {}

	/** Counts a card with these decks. */
	spend(kind: LimitKind, decks: DeckRef[]): void {
		const used = this.used[kind];
		for (const key of new Set(decks.flatMap((deck) => deck.keys))) used.set(key, (used.get(key) ?? 0) + 1);
	}

	/** Counts a card if there is room for it in one of the decks that bring it up. Returns whether there was. */
	take(kind: LimitKind, decks: DeckRef[], through: DeckRef[]): boolean {
		const hasRoom = through.some((deck) => deck.keys.every((key) => this.left(kind, key) > 0));
		if (hasRoom) this.spend(kind, decks);
		return hasRoom;
	}

	private left(kind: LimitKind, key: string): number {
		return (deckSettings(this.decks, key)[kind] ?? Infinity) - (this.used[kind].get(key) ?? 0);
	}
}
