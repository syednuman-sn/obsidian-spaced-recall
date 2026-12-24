import type { ReviewSession } from './session';

/** How many cards are left, for the top of the review pane. */
export function countsText(counts: ReturnType<ReviewSession['counts']>): string {
	const parts = [`${counts.due} due`, `${counts.new} new`];
	if (counts.learning > 0) parts.push(`${counts.learning} learning`);
	if (counts.early > 0) parts.push(`${counts.early} early`);
	return parts.join(', ');
}

/** The cards that did not come up but that the user can ask for. Empty if there are none. */
export function waitingText({ overLimit, notDue }: { overLimit: number; notDue: number }): string {
	const parts: string[] = [];
	if (overLimit > 0) parts.push(`Over today's limits: ${overLimit}.`);
	if (notDue > 0) parts.push(`Not due yet: ${notDue}.`);
	return parts.join(' ');
}

/** The cards that did not come up because of their decks. Empty if there are none. */
export function pausedText(paused: number, temporaryTag: string): string {
	if (paused === 0) return '';
	const orLeavesOut = temporaryTag === '' ? '' : ` or leaves out #${temporaryTag} cards`;
	return `Paused: ${paused}. ${paused === 1 ? 'Its' : 'Their'} deck is off${orLeavesOut}.`;
}
