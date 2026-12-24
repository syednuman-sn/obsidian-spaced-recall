import { describe, expect, it } from 'vitest';
import { parseEventLine, parseLog, serializeEvent, ReviewEvent } from '../src/storage/events';

const review: ReviewEvent = { v: 1, id: 'e1', device: 'dev-a', t: 1000, card: 'abc123', type: 'review', rating: 3, durationMs: 4200 };

describe('log lines', () => {
	it('round-trips an event', () => {
		expect(parseEventLine(serializeEvent(review), 'dev-a')).toEqual(review);
	});

	it('round-trips reset and suspend events', () => {
		for (const type of ['reset', 'suspend', 'unsuspend'] as const) {
			const event = { v: 1, id: 'x', device: 'd', t: 5, card: 'c', type };
			expect(parseEventLine(serializeEvent(event), 'd')).toEqual(event);
		}
	});

	it('round-trips an undo', () => {
		const undo = { v: 1, id: 'x', device: 'd', t: 5, card: 'c', type: 'undo' as const, undoes: 'e1' };
		expect(parseEventLine(serializeEvent(undo), 'd')).toEqual(undo);
	});

	it('fills in the device from the file name when missing', () => {
		expect(parseEventLine('{"id":"e","t":1,"card":"c","type":"reset"}', 'dev-b')).toMatchObject({ device: 'dev-b', v: 1 });
	});

	it.each([
		['empty', ''],
		['not JSON', 'hello'],
		['half-written', '{"id":"e1","t":10'],
		['array', '[1,2]'],
		['unknown type', '{"id":"e","t":1,"card":"c","type":"bury"}'],
		['bad rating', '{"id":"e","t":1,"card":"c","type":"review","rating":5}'],
		['manual rating 0', '{"id":"e","t":1,"card":"c","type":"review","rating":0}'],
		['no card', '{"id":"e","t":1,"type":"reset"}'],
		['no id', '{"t":1,"card":"c","type":"reset"}'],
		['bad time', '{"id":"e","t":"soon","card":"c","type":"reset"}'],
		['undo of nothing', '{"id":"e","t":1,"card":"c","type":"undo"}'],
		['conflict marker', '<<<<<<< HEAD'],
	])('rejects %s', (_name, line) => {
		expect(parseEventLine(line, 'd')).toBeNull();
	});

	it('drops a negative duration but keeps the review', () => {
		const e = parseEventLine('{"id":"e","t":1,"card":"c","type":"review","rating":1,"durationMs":-5}', 'd');
		expect(e).toMatchObject({ rating: 1 });
		expect(e && 'durationMs' in e).toBe(false);
	});

	it('keeps a logged due date, and drops one that is not a number', () => {
		const line = (due: unknown) => JSON.stringify({ id: 'e', t: 1, card: 'c', type: 'review', rating: 3, due });
		expect(parseEventLine(line(500), 'd')).toMatchObject({ due: 500 });
		const bad = parseEventLine(line('soon'), 'd');
		expect(bad).toMatchObject({ rating: 3 });
		expect(bad && 'due' in bad).toBe(false);
	});

	it('parses a log, skipping bad lines and blank lines', () => {
		const text = [serializeEvent(review), '', 'garbage', serializeEvent({ ...review, id: 'e2' }), '{"id":"e3","t":'].join('\n');
		const log = parseLog(text, 'dev-a');
		expect(log.events.map((e) => e.id)).toEqual(['e1', 'e2']);
		expect(log.skipped).toBe(2);
	});
});
