/**
 * Review log events. Each device appends these, one JSON object per line, to
 * its own log. Card state is never stored as the source of truth: it is always
 * the replay of every device's log.
 *
 * Ratings use the same numbers as ts-fsrs `Grade` (Again 1, Hard 2, Good 3,
 * Easy 4).
 */

export const LOG_FORMAT_VERSION = 1;

export type ReviewRating = 1 | 2 | 3 | 4;

interface EventBase {
	/** Log format version, for later migrations. */
	v: number;
	/** Unique within the device that wrote it. */
	id: string;
	/** The device that wrote it, which is also in the log file's name. */
	device: string;
	/** When it happened, in milliseconds since the epoch. Replay orders by this. */
	t: number;
	/** The card side's key: its block ID, plus `:rev` for the reverse side. */
	card: string;
}

export interface ReviewEvent extends EventBase {
	type: 'review';
	rating: ReviewRating;
	/** Time spent answering, in milliseconds, if known. */
	durationMs?: number;
	/** The due date chosen for the card, in milliseconds since the epoch. Replay keeps it while it still fits. */
	due?: number;
}

/** Forget the card's history: it is new again. */
export interface ResetEvent extends EventBase {
	type: 'reset';
}

export interface SuspendEvent extends EventBase {
	type: 'suspend' | 'unsuspend';
}

/** Takes back an earlier event of the same device, such as a wrong grade. */
export interface UndoEvent extends EventBase {
	type: 'undo';
	/** The `id` of the event it takes back. */
	undoes: string;
}

export type LogEvent = ReviewEvent | ResetEvent | SuspendEvent | UndoEvent;

/** What a caller supplies; the store fills in id, device, time and version. */
export type NewLogEvent =
	| { type: 'review'; card: string; rating: ReviewRating; durationMs?: number; due?: number }
	| { type: 'reset' | 'suspend' | 'unsuspend'; card: string }
	| { type: 'undo'; card: string; undoes: string };

const TYPES = new Set(['review', 'reset', 'suspend', 'unsuspend', 'undo']);

export function serializeEvent(event: LogEvent): string {
	return JSON.stringify(event);
}

function isRating(value: unknown): value is ReviewRating {
	return value === 1 || value === 2 || value === 3 || value === 4;
}

/**
 * Reads one log line. Returns null for anything malformed (a half-written
 * last line after a crash, a sync conflict marker) or for event types from a
 * newer version, so one bad line never blocks the rest of the log.
 * `fileDevice` fills in the device when a line lacks one.
 */
export function parseEventLine(line: string, fileDevice: string): LogEvent | null {
	const trimmed = line.trim();
	if (trimmed === '' || !trimmed.startsWith('{')) return null;
	let raw: unknown;
	try {
		raw = JSON.parse(trimmed);
	} catch {
		return null;
	}
	if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const o = raw as Record<string, unknown>;
	if (typeof o.type !== 'string' || !TYPES.has(o.type)) return null;
	if (typeof o.id !== 'string' || o.id === '') return null;
	if (typeof o.card !== 'string' || o.card === '') return null;
	if (typeof o.t !== 'number' || !Number.isFinite(o.t)) return null;
	const base: EventBase = {
		v: typeof o.v === 'number' ? o.v : LOG_FORMAT_VERSION,
		id: o.id,
		device: typeof o.device === 'string' && o.device !== '' ? o.device : fileDevice,
		t: o.t,
		card: o.card,
	};
	if (o.type === 'review') {
		if (!isRating(o.rating)) return null;
		const event: ReviewEvent = { ...base, type: 'review', rating: o.rating };
		if (typeof o.durationMs === 'number' && Number.isFinite(o.durationMs) && o.durationMs >= 0) {
			event.durationMs = o.durationMs;
		}
		if (typeof o.due === 'number' && Number.isFinite(o.due)) event.due = o.due;
		return event;
	}
	if (o.type === 'undo') return typeof o.undoes === 'string' ? { ...base, type: 'undo', undoes: o.undoes } : null;
	return { ...base, type: o.type as 'reset' | 'suspend' | 'unsuspend' };
}

export interface ParsedLog {
	events: LogEvent[];
	/** Lines that could not be read. */
	skipped: number;
}

export function parseLog(text: string, fileDevice: string): ParsedLog {
	const events: LogEvent[] = [];
	let skipped = 0;
	for (const line of text.split('\n')) {
		if (line.trim() === '') continue;
		const event = parseEventLine(line, fileDevice);
		if (event) events.push(event);
		else skipped++;
	}
	return { events, skipped };
}
