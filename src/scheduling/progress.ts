import type { CardSchedule } from './cardScheduler';

/** A card that comes back after this many days or more counts as learned. */
const LEARNED_DAYS = 21;

/** How far the user is with a card. */
export type Progress = 'new' | 'learning' | 'review' | 'learned';

export function progressOf({ phase, intervalDays }: Pick<CardSchedule, 'phase' | 'intervalDays'>): Progress {
	if (phase === 'new') return 'new';
	if (phase !== 'review') return 'learning';
	return intervalDays < LEARNED_DAYS ? 'review' : 'learned';
}

/**
 * Whether the user keeps forgetting a card, which often means that it is hard
 * to learn as it is written. A card with `threshold` lapses is one until it is
 * learned after all. With a threshold of 0 no card is.
 */
export function isLeech(schedule: Pick<CardSchedule, 'phase' | 'intervalDays' | 'lapses'>, threshold: number): boolean {
	return threshold > 0 && schedule.lapses >= threshold && progressOf(schedule) !== 'learned';
}
