import { plural } from '../utils/plural';
import type { Overview } from './overview';

/** The most important line of the dashboard. */
export function headline({ due, fresh }: Pick<Overview, 'due' | 'fresh'>): string {
	return due + fresh === 0 ? 'Nothing to review right now' : `${plural(due + fresh, 'review')} to do`;
}

/** What the reviews to do consist of, and what is coming. */
export function workloadText({ due, fresh, tomorrow, week }: Pick<Overview, 'due' | 'fresh' | 'tomorrow' | 'week'>): string {
	const parts: string[] = [];
	if (due + fresh > 0) parts.push(`${due} due, ${fresh} new.`);
	if (week > 0) parts.push(`Coming up: ${tomorrow} tomorrow, ${week} in the next 7 days.`);
	return parts.join(' ');
}

/** A stretch of time, such as `20 min` or `3.3 h`. */
export function timeText(ms: number): string {
	const minutes = ms / 60_000;
	if (minutes >= 59.5) return `${Math.round(minutes / 6) / 10} h`;
	return `${minutes > 0 ? Math.max(1, Math.round(minutes)) : 0} min`;
}

/** A share in percent. It is only 0% or 100% if it is exactly that. */
export function shareText(share: number | null): string {
	if (share === null) return '–';
	const percent = Math.round(share * 100);
	return `${share > 0 && share < 1 ? Math.min(99, Math.max(1, percent)) : percent}%`;
}
