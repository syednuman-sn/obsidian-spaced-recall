import type { IndexedCard } from '../cards/types';
import { localDay } from '../scheduling/days';
import type { ReviewEntry } from '../storage/replay';

const FILTERS = ['all', 'temporary', 'edited', 'failed'] as const;

/** Ways to narrow a session down to some of the cards. */
export type CardFilter = (typeof FILTERS)[number];

/** What a session is about. */
export interface ReviewScope {
	/** Key of the deck to review, sub-decks included, or null for all decks. */
	deck: string | null;
	filter: CardFilter;
}

export const EVERYTHING: ReviewScope = { deck: null, filter: 'all' };

/** The scope in a view's state, or null if there is none. */
export function readScope(state: unknown): ReviewScope | null {
	const { deck, filter } = (state ?? {}) as Partial<Record<keyof ReviewScope, unknown>>;
	const found = FILTERS.find((name) => name === filter);
	return found && (deck === null || typeof deck === 'string') ? { deck, filter: found } : null;
}

/** How many days back a card counts as failed, today included. */
const FAILED_DAYS = 7;

export function passesFilter(
	filter: CardFilter,
	card: Pick<IndexedCard, 'temporary' | 'editedAt'>,
	reviews: readonly ReviewEntry[],
	now: number,
): boolean {
	switch (filter) {
		case 'all':
			return true;
		case 'temporary':
			return card.temporary;
		case 'edited':
			return localDay(card.editedAt) === localDay(now);
		case 'failed':
			return reviews.some(({ t, rating }) => rating === 1 && localDay(t) > localDay(now) - FAILED_DAYS);
	}
}
