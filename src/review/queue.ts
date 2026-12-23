import { parseSideKey } from '../cards/blockIds';
import type { CardSchedule } from '../scheduling/cardScheduler';
import { isDue } from '../scheduling/reviewScheduler';

/** How early a learning card may come back when nothing else is left, so the user need not wait. */
const LEARN_AHEAD_MS = 20 * 60_000;

export interface Candidate {
	key: string;
	schedule: CardSchedule;
}

/** The cards that can come up in this sitting. Each group is in the order to show it, soonest due first. */
export interface QueueGroups {
	/** Learning cards whose step is over. */
	steps: Candidate[];
	/** Due reviews. */
	reviews: Candidate[];
	/** New cards. */
	fresh: Candidate[];
	/** Learning cards due very soon. */
	soon: Candidate[];
}

export function groupQueue(candidates: Candidate[], now: number): QueueGroups {
	const steps: Candidate[] = [];
	const reviews: Candidate[] = [];
	const fresh: Candidate[] = [];
	const soon: Candidate[] = [];
	for (const c of candidates) {
		const { dueAt, phase } = c.schedule;
		if (dueAt === null) fresh.push(c);
		else if (isDue(c.schedule, now)) (phase === 'review' ? reviews : steps).push(c);
		else if (phase !== 'review' && dueAt <= now + LEARN_AHEAD_MS) soon.push(c);
	}
	for (const group of [steps, reviews, soon]) group.sort((a, b) => (a.schedule.dueAt ?? 0) - (b.schedule.dueAt ?? 0));
	return { steps, reviews, fresh, soon };
}

/**
 * The cards to show now, in order. The other direction of the card just
 * answered goes behind the rest, since the answer is still fresh in mind.
 */
export function orderQueue(candidates: Candidate[], now: number, lastBlockId: string | null): Candidate[] {
	const { steps, reviews, fresh, soon } = groupQueue(candidates, now);
	const queue = [...steps, ...reviews, ...fresh, ...soon];
	const isLast = (c: Candidate) => parseSideKey(c.key).blockId === lastBlockId;
	return [...queue.filter((c) => !isLast(c)), ...queue.filter(isLast)];
}
