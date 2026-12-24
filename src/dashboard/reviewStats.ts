import { localDay } from '../scheduling/days';
import type { CardHistory } from '../storage/replay';

/** What the user did over a number of days. */
export interface PeriodStats {
	reviews: number;
	/** The share of cards that the user still knew from an earlier day, from 0 to 1. Null if none came up. */
	remembered: number | null;
	timeMs: number;
	/** Cards seen for the first time. */
	newCards: number;
}

export type Period = 'today' | 'week' | 'month' | 'all';

interface Answer {
	day: number;
	durationMs: number;
	isNew: boolean;
	/** Whether the user still knew the card from an earlier day. Null for new cards, and for repeats on the same day. */
	knew: boolean | null;
}

function answersOf({ reviews }: Pick<CardHistory, 'reviews'>): Answer[] {
	let lastDay: number | null = null;
	return reviews.map(({ t, rating, durationMs = 0 }) => {
		const day = localDay(t);
		const answer = { day, durationMs, isNew: lastDay === null, knew: lastDay !== null && lastDay < day ? rating > 1 : null };
		lastDay = day;
		return answer;
	});
}

function addUp(answers: Answer[]): PeriodStats {
	const asked = answers.filter(({ knew }) => knew !== null);
	return {
		reviews: answers.length,
		remembered: asked.length === 0 ? null : asked.filter(({ knew }) => knew).length / asked.length,
		timeMs: answers.reduce((sum, { durationMs }) => sum + durationMs, 0),
		newCards: answers.filter(({ isNew }) => isNew).length,
	};
}

/** Adds up the reviews in `histories`. Each period ends today. */
export function reviewStats(histories: Iterable<Pick<CardHistory, 'reviews'>>, now: number): Record<Period, PeriodStats> {
	const answers = [...histories].flatMap(answersOf);
	const today = localDay(now);
	const lastDays = (days: number) => addUp(answers.filter(({ day }) => day > today - days));
	return { today: lastDays(1), week: lastDays(7), month: lastDays(30), all: lastDays(Infinity) };
}
