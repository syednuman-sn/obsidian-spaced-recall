import type { IndexStats } from '../cards/cardIndex';
import type { ScheduleSummary } from '../scheduling/reviewScheduler';

function plural(n: number, noun: string): string {
	return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

/**
 * The text of the card count. Cards and reviews are different numbers: a
 * reversed card is reviewed once per direction, and a card without its own ID
 * cannot be reviewed at all. The text says so whenever it makes them differ.
 */
export function cardCountLines(stats: IndexStats, schedule: ScheduleSummary): string[] {
	const reviews = schedule.due + schedule.new + schedule.later + schedule.paused + schedule.suspended;
	const states = [`${schedule.due} due today`, `${schedule.new} new`, `${schedule.later} later`];
	if (schedule.paused > 0) states.push(`${schedule.paused} paused`);
	if (schedule.suspended > 0) states.push(`${schedule.suspended} suspended`);

	const lines = [`${plural(stats.cards, 'card')} in ${plural(stats.notes, 'note')}`, `${plural(reviews, 'review')}: ${states.join(', ')}`];
	if (stats.twoWay === 1) lines.push('1 reversed card counts as two reviews, one per direction.');
	else if (stats.twoWay > 1) lines.push(`${stats.twoWay} reversed cards count as two reviews each, one per direction.`);

	const needId = stats.missingIds + stats.duplicateIds;
	if (needId === 1) lines.push('1 card needs an ID before you can review it.');
	else if (needId > 1) lines.push(`${needId} cards need an ID before you can review them.`);

	if (stats.emptyAnswers > 0) lines.push(`${plural(stats.emptyAnswers, 'card')} ${stats.emptyAnswers === 1 ? 'has' : 'have'} no answer yet.`);
	return lines;
}
