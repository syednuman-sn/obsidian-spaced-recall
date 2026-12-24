import { LogEvent, ReviewRating, UndoEvent } from './events';

/** One review in a card's history, in the shape ts-fsrs needs to replay it. */
export interface ReviewEntry {
	t: number;
	rating: ReviewRating;
	durationMs?: number;
	/** The due date logged with the review, if any. */
	due?: number;
	device: string;
}

/**
 * What the logs say about one card side. `CardScheduler` turns `reviews` into
 * FSRS memory state and a due date.
 */
export interface CardHistory {
	/** Reviews since the last reset, oldest first. */
	reviews: ReviewEntry[];
	suspended: boolean;
	/** Time of the last reset, or null if never reset. */
	resetAt: number | null;
	/** Time of the newest event for this card. */
	lastEventAt: number;
}

export type ReviewState = Map<string, CardHistory>;

/** The fields that place an event on the shared timeline. */
export type EventOrder = Pick<LogEvent, 't' | 'device' | 'id'>;

/** Total order for events from all devices: time, then device, then id. */
export function compareEvents(a: EventOrder, b: EventOrder): number {
	if (a.t !== b.t) return a.t - b.t;
	if (a.device !== b.device) return a.device < b.device ? -1 : 1;
	if (a.id !== b.id) return a.id < b.id ? -1 : 1;
	return 0;
}

/** Tells an event from every other one, since an `id` is unique only within its device. */
export function eventKey(e: Pick<LogEvent, 'device' | 'id'>): string {
	return `${e.device}\u0000${e.id}`;
}

/**
 * Merges every device's events into one timeline. An event seen twice (a log
 * file copied by a sync tool) counts once.
 */
export function mergeLogs(logs: LogEvent[][]): LogEvent[] {
	const seen = new Set<string>();
	const merged: LogEvent[] = [];
	for (const log of logs) {
		for (const event of log) {
			const key = eventKey(event);
			if (seen.has(key)) continue;
			seen.add(key);
			merged.push(event);
		}
	}
	return merged.sort(compareEvents);
}

/** Applies one event to the state. Events must arrive in `compareEvents` order. An undo reaches back, so it takes a `replay`. */
export function applyEvent(state: ReviewState, event: Exclude<LogEvent, UndoEvent>): void {
	let card = state.get(event.card);
	if (!card) {
		card = { reviews: [], suspended: false, resetAt: null, lastEventAt: event.t };
		state.set(event.card, card);
	}
	card.lastEventAt = Math.max(card.lastEventAt, event.t);
	switch (event.type) {
		case 'review': {
			const entry: ReviewEntry = { t: event.t, rating: event.rating, device: event.device };
			if (event.durationMs !== undefined) entry.durationMs = event.durationMs;
			if (event.due !== undefined) entry.due = event.due;
			card.reviews.push(entry);
			break;
		}
		case 'reset':
			card.reviews = [];
			card.resetAt = event.t;
			break;
		case 'suspend':
			card.suspended = true;
			break;
		case 'unsuspend':
			card.suspended = false;
			break;
	}
}

/** Rebuilds all card state from the merged logs of every device, leaving out what was taken back. */
export function replay(events: LogEvent[]): ReviewState {
	const undone = new Set(events.flatMap((e) => (e.type === 'undo' ? eventKey({ device: e.device, id: e.undoes }) : [])));
	const state: ReviewState = new Map();
	for (const event of events) {
		if (event.type !== 'undo' && !undone.has(eventKey(event))) applyEvent(state, event);
	}
	return state;
}
