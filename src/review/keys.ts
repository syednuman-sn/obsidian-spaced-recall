import { GradingButtons, gradingOptions } from '../scheduling/grading';
import type { ReviewRating } from '../storage/events';

export type ReviewAction = { type: 'reveal' | 'context' | 'edit' } | { type: 'grade'; rating: ReviewRating };

type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat'>;

const GOOD: ReviewRating = 3;

/** What a key does in the review pane, or null to leave it to Obsidian. */
export function keyAction(press: KeyPress, state: { revealed: boolean; buttons: GradingButtons }): ReviewAction | null {
	if (press.ctrlKey || press.metaKey || press.altKey || press.repeat) return null;
	const key = press.key.toLowerCase();
	if (key === 'c') return { type: 'context' };
	if (key === 'e') return { type: 'edit' };
	if (key === ' ' || key === 'enter') return state.revealed ? { type: 'grade', rating: GOOD } : { type: 'reveal' };
	if (!state.revealed) return null;

	// Some layouts, such as French, type digits only with Shift, so the
	// position of the key counts too.
	const digit = /^[1-4]$/.test(key) ? key : /^(?:Digit|Numpad)([1-4])$/.exec(press.code)?.[1];
	const option = digit ? gradingOptions(state.buttons)[Number(digit) - 1] : undefined;
	return option ? { type: 'grade', rating: option.rating } : null;
}
