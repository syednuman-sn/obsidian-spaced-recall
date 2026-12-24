import { fnv1aMulberry32Rng } from 'ts-fsrs';
import { parseSideKey } from '../cards/blockIds';
import type { DeckRef, IndexedCard } from '../cards/types';
import type { DailyLimits, LimitKind } from '../decks/dailyLimits';
import { DeckSettingsMap, isShuffled } from '../decks/deckRules';
import type { CardSchedule } from '../scheduling/cardScheduler';
import { localDay } from '../scheduling/days';
import { isDue } from '../scheduling/reviewScheduler';

/** How early a learning card may come back when nothing else is left, so the user need not wait. */
const LEARN_AHEAD_MS = 20 * 60_000;

/** A card side that a session can ask. */
export interface Candidate {
	key: string;
	card: IndexedCard;
	/** The decks that bring it into the session. */
	through: DeckRef[];
	schedule: CardSchedule;
}

/** The cards of a session. Each group is in the order to show it, soonest due first. */
export interface QueueGroups {
	/** Learning cards whose step is over. */
	steps: Candidate[];
	/** Due reviews that fit in today's limits. */
	reviews: Candidate[];
	/** New cards that fit in today's limits. */
	fresh: Candidate[];
	/** Learning cards due very soon. */
	soon: Candidate[];
	/** Due and new cards over today's limits. */
	overLimit: Candidate[];
	/** Cards that are not due yet. */
	notDue: Candidate[];
}

function groupOf(schedule: CardSchedule, now: number): Exclude<keyof QueueGroups, 'overLimit'> {
	const isLearning = schedule.phase !== 'review';
	if (schedule.dueAt === null) return 'fresh';
	if (isDue(schedule, now)) return isLearning ? 'steps' : 'reviews';
	return isLearning && schedule.dueAt <= now + LEARN_AHEAD_MS ? 'soon' : 'notDue';
}

/**
 * Mixes the cards of the decks set to a random order. They trade places only
 * with each other. The order changes from day to day but not in between, as
 * the queue is worked out again for every card.
 */
function shuffle(candidates: Candidate[], decks: DeckSettingsMap, now: number): Candidate[] {
	const isMixed = (c: Candidate) => c.through.some((deck) => isShuffled(deck, decks));
	const mixed = candidates
		.filter(isMixed)
		.map((c) => ({ c, rank: fnv1aMulberry32Rng(`${c.key}/${localDay(now)}`)() }))
		.sort((a, b) => b.rank - a.rank);
	return candidates.map((c) => (isMixed(c) ? (mixed.pop()?.c ?? c) : c));
}

/** Sorts out what can come up now. `limits` must already count what was answered today. */
export function groupQueue(candidates: Candidate[], decks: DeckSettingsMap, limits: DailyLimits, now: number): QueueGroups {
	const groups: QueueGroups = { steps: [], reviews: [], fresh: [], soon: [], overLimit: [], notDue: [] };
	for (const c of shuffle(candidates, decks, now)) groups[groupOf(c.schedule, now)].push(c);
	for (const group of [groups.steps, groups.reviews, groups.soon, groups.notDue]) {
		group.sort((a, b) => (a.schedule.dueAt ?? 0) - (b.schedule.dueAt ?? 0));
	}
	const withinLimit = (group: Candidate[], kind: LimitKind) =>
		group.filter((c) => {
			const fits = limits.take(kind, c.card.decks, c.through);
			if (!fits) groups.overLimit.push(c);
			return fits;
		});
	groups.reviews = withinLimit(groups.reviews, 'reviewsPerDay');
	groups.fresh = withinLimit(groups.fresh, 'newPerDay');
	return groups;
}

/**
 * Puts the other direction of the card just answered behind the rest, since
 * the answer is still fresh in mind.
 */
export function keepSidesApart(queue: Candidate[], lastBlockId: string | null): Candidate[] {
	const isLast = (c: Candidate) => parseSideKey(c.key).blockId === lastBlockId;
	return [...queue.filter((c) => !isLast(c)), ...queue.filter(isLast)];
}
