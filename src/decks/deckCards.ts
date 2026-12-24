import { parseSideKey } from '../cards/blockIds';
import type { CardIndex } from '../cards/cardIndex';
import type { VaultCards } from '../scheduling/reviewScheduler';
import type { SpacedRecallSettings } from '../settings';
import { openDecks, retentionFor } from './deckRules';

/** Tells the scheduler what the decks and their settings mean for each card in the vault. */
export function cardsInDecks(index: CardIndex, settings: () => SpacedRecallSettings): VaultCards {
	const find = (key: string) => index.get(parseSideKey(key).blockId);
	return {
		*keys() {
			for (const { key } of index.sides()) yield key;
		},
		isPaused(key) {
			const card = find(key);
			return card !== undefined && openDecks(card, settings().decks).length === 0;
		},
		retention(key) {
			const card = find(key);
			return card ? retentionFor(card, settings()) : settings().desiredRetention;
		},
	};
}
