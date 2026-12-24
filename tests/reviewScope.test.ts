import { describe, expect, it } from 'vitest';
import { passesFilter, readScope } from '../src/review/scope';
import type { ReviewEntry } from '../src/storage/replay';

const at = (day: number, hour: number) => new Date(2026, 0, day, hour).getTime();
const NOW = at(12, 9);
const card = { temporary: false, editedAt: at(1, 9) };
const review = (t: number, rating: 1 | 2 | 3 | 4): ReviewEntry => ({ t, rating, device: 'dev' });

describe('passesFilter', () => {
	it('lets every card through without a filter', () => {
		expect(passesFilter('all', card, [], NOW)).toBe(true);
	});

	it('finds temporary cards', () => {
		expect(passesFilter('temporary', { ...card, temporary: true }, [], NOW)).toBe(true);
		expect(passesFilter('temporary', card, [], NOW)).toBe(false);
	});

	it('finds cards in notes changed since midnight', () => {
		const edited = (editedAt: number) => passesFilter('edited', { ...card, editedAt }, [], NOW);
		expect([edited(at(12, 0)), edited(at(11, 23))]).toEqual([true, false]);
	});

	it('finds cards answered Again on one of the last seven days, even if they went well since', () => {
		const failed = (reviews: ReviewEntry[]) => passesFilter('failed', card, reviews, NOW);
		expect(failed([review(at(6, 0), 1), review(at(7, 9), 3)])).toBe(true);
		expect(failed([review(at(5, 23), 1), review(at(7, 9), 2)])).toBe(false);
		expect(failed([])).toBe(false);
	});
});

describe('readScope', () => {
	it('takes a scope that a view was opened with', () => {
		expect(readScope({ deck: 'dbms', filter: 'all' })).toEqual({ deck: 'dbms', filter: 'all' });
		expect(readScope({ deck: null, filter: 'failed', extra: 1 })).toEqual({ deck: null, filter: 'failed' });
	});

	it('takes nothing else for one', () => {
		for (const state of [undefined, null, {}, { deck: 'dbms' }, { deck: 3, filter: 'all' }, { deck: null, filter: 'due' }]) {
			expect(readScope(state)).toBeNull();
		}
	});
});
