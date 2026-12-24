import type { IndexedCard } from '../cards/types';
import { localDay } from '../scheduling/days';
import type { ReviewEntry } from '../storage/replay';

/** Ways to narrow a session down to some of the cards. */
export type CardFilter = 'all' | 'temporary' | 'edited' | 'failed';

/** What a session is about. */
export interface ReviewScope {
	/** Key of the deck to review, sub-decks included, or null for all decks. */
	deck: string | null;
	filter: CardFilter;
}

export const EVERYTHING: ReviewScope = { deck: null, filter: 'all' };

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
