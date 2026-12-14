import { describe, expect, it } from 'vitest';
import { DefaultScheduler, Rating } from 'ts-fsrs';

// Smoke test: ts-fsrs loads and schedules in this toolchain.
describe('ts-fsrs', () => {
	it('schedules a new card further out for Good than Again', async () => {
		const now = new Date('2026-01-01T00:00:00Z');
		const scheduler = await DefaultScheduler({ enableFuzz: false });
		const card = scheduler.newCard({ now });
		const again = scheduler.review({ card, now, grade: Rating.Again }).card;
		const good = scheduler.review({ card, now, grade: Rating.Good }).card;
		expect(good.dueAt.getTime()).toBeGreaterThan(again.dueAt.getTime());
	});
});
