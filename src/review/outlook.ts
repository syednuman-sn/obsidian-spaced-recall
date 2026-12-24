import type { CardIndex } from '../cards/cardIndex';
import type { IndexedCard } from '../cards/types';
import { DailyLimits, LimitKind, usedToday } from '../decks/dailyLimits';
import { DeckSettingsMap, openDecks } from '../decks/deckRules';
import type { ReviewScheduler } from '../scheduling/reviewScheduler';
import type { CardHistory } from '../storage/replay';
import { Candidate, groupQueue, QueueGroups } from './queue';
import { passesFilter, ReviewScope } from './scope';

/** The cards in a scope, as they stand now. */
export interface Outlook {
	groups: QueueGroups;
	/** How many more there are that no deck lets through. */
	paused: number;
}

interface Side {
	key: string;
	card: IndexedCard;
	history: CardHistory | undefined;
	/** What it counts as in today's limits, if it was answered today. */
	used: LimitKind | null;
}

/** Every card in the vault at one moment. One snapshot can tell the outlook for many scopes, such as each deck. */
export class Snapshot {
	private readonly sides: Side[];

	constructor(
		index: CardIndex,
		private readonly scheduler: ReviewScheduler,
		private readonly decks: DeckSettingsMap,
		private readonly now: number,
	) {
		this.sides = [...index.sides()].map(({ key, card }) => {
			const history = scheduler.history(key);
			return { key, card, history, used: usedToday(history?.reviews ?? [], now) };
		});
	}

	/**
	 * What a session about these cards can ask. The one on screen goes first,
	 * so that a card added before it cannot take its place in the limits.
	 */
	look({ deck, filter }: ReviewScope, onScreen?: string): Outlook {
		const { decks, now } = this;
		const limits = new DailyLimits(decks);
		const candidates: Candidate[] = [];
		let paused = 0;
		for (const { key, card, history, used } of this.sides) {
			if (used) limits.spend(used, card.decks);

			const inScope = deck === null ? card.decks : card.decks.filter(({ keys }) => keys.includes(deck));
			if (inScope.length === 0 || history?.suspended || !passesFilter(filter, card, history?.reviews ?? [], now)) continue;
			const through = openDecks({ decks: inScope, temporary: card.temporary }, decks);
			if (through.length === 0) {
				paused++;
				continue;
			}
			const candidate = { key, card, through, schedule: this.scheduler.get(key) };
			if (key === onScreen) candidates.unshift(candidate);
			else candidates.push(candidate);
		}
		return { groups: groupQueue(candidates, decks, limits, now), paused };
	}
}
