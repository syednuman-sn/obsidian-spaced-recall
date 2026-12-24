import { describe, expect, it } from 'vitest';
import { LogEvent, ReviewRating } from '../src/storage/events';
import { compareEvents, mergeLogs, replay } from '../src/storage/replay';

let n = 0;
function rev(device: string, t: number, card: string, rating: ReviewRating, id = `e${++n}`): LogEvent {
	return { v: 1, id, device, t, card, type: 'review', rating };
}
function ev(device: string, t: number, card: string, type: 'reset' | 'suspend' | 'unsuspend', id = `e${++n}`): LogEvent {
	return { v: 1, id, device, t, card, type };
}
function undo(device: string, t: number, card: string, undoes: string): LogEvent {
	return { v: 1, id: `e${++n}`, device, t, card, type: 'undo', undoes };
}
/** The state that these logs add up to. */
function stateOf(...logs: LogEvent[][]) {
	return replay(mergeLogs(logs));
}

describe('mergeLogs', () => {
	it('interleaves devices by timestamp', () => {
		const a = [rev('a', 1, 'c', 3), rev('a', 5, 'c', 3)];
		const b = [rev('b', 3, 'c', 1), rev('b', 7, 'c', 4)];
		expect(mergeLogs([a, b]).map((e) => e.t)).toEqual([1, 3, 5, 7]);
	});

	it('breaks timestamp ties by device, then id, the same way every time', () => {
		const x = rev('b', 1, 'c', 3, 'z');
		const y = rev('a', 1, 'c', 3, 'z');
		const z = rev('a', 1, 'c', 3, 'y');
		expect(mergeLogs([[x], [y, z]])).toEqual([z, y, x]);
		expect(mergeLogs([[y, z], [x]])).toEqual([z, y, x]);
	});

	it('counts a duplicated event once', () => {
		const e = rev('a', 1, 'c', 3, 'same');
		expect(mergeLogs([[e], [{ ...e }]])).toHaveLength(1);
	});

	it('keeps events with the same id from different devices', () => {
		expect(mergeLogs([[rev('a', 1, 'c', 3, 'same')], [rev('b', 1, 'c', 3, 'same')]])).toHaveLength(2);
	});

	it('does not depend on the order of lines in a file', () => {
		const events = [rev('a', 9, 'c', 3), rev('a', 2, 'c', 1), rev('a', 5, 'c', 2)];
		expect(mergeLogs([events]).map((e) => e.t)).toEqual([2, 5, 9]);
	});

	it('compareEvents is zero only for the same event', () => {
		const e = rev('a', 1, 'c', 3, 'q');
		expect(compareEvents(e, { ...e })).toBe(0);
	});
});

describe('replay', () => {
	it('builds each card history from every device', () => {
		const phone = [rev('phone', 100, 'card1', 3), rev('phone', 300, 'card1', 4)];
		const laptop = [rev('laptop', 200, 'card1', 1, 'l1'), rev('laptop', 150, 'card2', 2)];
		const state = stateOf(phone, laptop);
		expect(state.get('card1')?.reviews.map((r) => [r.t, r.rating, r.device])).toEqual([
			[100, 3, 'phone'],
			[200, 1, 'laptop'],
			[300, 4, 'phone'],
		]);
		expect(state.get('card1')?.lastEventAt).toBe(300);
		expect(state.get('card2')?.reviews).toHaveLength(1);
	});

	it('gives the same state whatever order the logs are read in', () => {
		const a = [rev('a', 1, 'c', 3), ev('a', 4, 'c', 'suspend'), rev('a', 6, 'd', 2)];
		const b = [rev('b', 2, 'c', 1), ev('b', 5, 'c', 'unsuspend'), ev('b', 3, 'd', 'reset')];
		const c = [rev('c', 2, 'c', 4)];
		const expected = stateOf(a, b, c);
		expect(stateOf(c, b, a)).toEqual(expected);
		expect(stateOf(b, a, c)).toEqual(expected);
	});

	it('applies a reset only to reviews before it', () => {
		const state = stateOf([rev('a', 1, 'c', 3), rev('a', 2, 'c', 3)], [ev('b', 3, 'c', 'reset')], [rev('a', 4, 'c', 1)]);
		expect(state.get('c')).toMatchObject({ resetAt: 3, reviews: [{ t: 4, rating: 1 }] });
	});

	it('lets the later of suspend and unsuspend win across devices', () => {
		const suspendedLast = stateOf([ev('a', 1, 'c', 'unsuspend')], [ev('b', 2, 'c', 'suspend')]);
		expect(suspendedLast.get('c')?.suspended).toBe(true);
		const unsuspendedLast = stateOf([ev('a', 3, 'c', 'unsuspend')], [ev('b', 2, 'c', 'suspend')]);
		expect(unsuspendedLast.get('c')?.suspended).toBe(false);
	});

	it('keeps the reverse side of a card separate', () => {
		const state = stateOf([rev('a', 1, 'abc', 3), rev('a', 2, 'abc:rev', 1)]);
		expect(state.get('abc')?.reviews[0]?.rating).toBe(3);
		expect(state.get('abc:rev')?.reviews[0]?.rating).toBe(1);
	});

	it('keeps the review duration', () => {
		const e: LogEvent = { v: 1, id: 'x', device: 'a', t: 1, card: 'c', type: 'review', rating: 2, durationMs: 1500 };
		expect(stateOf([e]).get('c')?.reviews[0]?.durationMs).toBe(1500);
	});

	it('leaves out a review that was taken back, whatever order the logs are read in', () => {
		const a = [rev('a', 1, 'c', 3), rev('a', 2, 'c', 1, 'wrong'), undo('a', 3, 'c', 'wrong'), rev('a', 4, 'c', 4)];
		const b = [rev('b', 5, 'c', 2)];
		expect(stateOf(a, b).get('c')?.reviews.map((r) => r.rating)).toEqual([3, 4, 2]);
		expect(stateOf(b, [...a].reverse())).toEqual(stateOf(a, b));
	});

	it('makes a card new again when its only review was taken back', () => {
		expect(stateOf([rev('a', 1, 'c', 3, 'only'), undo('a', 2, 'c', 'only')]).get('c')?.reviews ?? []).toEqual([]);
	});

	it('takes back only what the same device did', () => {
		const state = stateOf([rev('a', 1, 'c', 3, 'same'), undo('a', 2, 'c', 'same')], [rev('b', 1, 'c', 4, 'same')]);
		expect(state.get('c')?.reviews.map((r) => r.device)).toEqual(['b']);
	});

	it('takes back a review that is also in the log of another device', () => {
		const wrong = rev('a', 1, 'c', 1, 'wrong');
		expect(stateOf([wrong, undo('a', 2, 'c', 'wrong')], [{ ...wrong }]).get('c')?.reviews ?? []).toEqual([]);
	});

	it('returns empty state for no logs', () => {
		expect(stateOf().size).toBe(0);
	});
});
