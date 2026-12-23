import { ReviewRating } from '../storage/events';

/** How many buttons the review pane offers. */
export type GradingButtons = 2 | 4;

export interface GradingOption {
	rating: ReviewRating;
	label: string;
}

const AGAIN: GradingOption = { rating: 1, label: 'Again' };
const HARD: GradingOption = { rating: 2, label: 'Hard' };
const GOOD: GradingOption = { rating: 3, label: 'Good' };
const EASY: GradingOption = { rating: 4, label: 'Easy' };

/**
 * The grades on offer. Two-button grading uses the same rating numbers, so
 * logs from both modes mix freely and the user can switch at any time.
 */
export function gradingOptions(buttons: GradingButtons): GradingOption[] {
	return buttons === 2 ? [AGAIN, GOOD] : [AGAIN, HARD, GOOD, EASY];
}
