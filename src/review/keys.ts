import { GradingButtons, gradingOptions } from '../scheduling/grading';
import type { ReviewRating } from '../storage/events';

export type ReviewAction = { type: 'reveal' | 'context' | 'edit' | 'undo' | 'deck' | 'filter' } | { type: 'grade'; rating: ReviewRating };

type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat'>;

const GOOD: ReviewRating = 3;

/** What a key does in the review pane, or null to leave it to Obsidian. `asking` is false once no card is left. */
export function keyAction(press: KeyPress, state: { asking: boolean; revealed: boolean; buttons: GradingButtons }): ReviewAction | null {
	if (press.altKey || press.repeat) return null;
	const key = press.key.toLowerCase();
	if (press.ctrlKey || press.metaKey) return key === 'z' && !press.shiftKey ? { type: 'undo' } : null;
	if (key === 'u') return { type: 'undo' };
	if (key === 'd') return { type: 'deck' };
	if (key === 'f') return { type: 'filter' };
	if (!state.asking) return null;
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
