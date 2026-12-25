import { plural } from '../utils/plural';

/** How much the user chose, before the start. */
export function choiceText(cards: number, notes: number): string {
	return cards === 0 ? 'No cards selected' : `${plural(cards, 'card')} from ${plural(notes, 'note')}`;
}

/** How a round went. */
export function resultText(knew: number, answered: number): string {
	if (answered === 1) return knew === 1 ? 'You knew the card' : 'You missed the card';
	if (knew < answered) return `You knew ${knew} of ${answered} cards`;
	return answered === 2 ? 'You knew both cards' : `You knew all ${answered} cards`;
}

export function repeatText(missed: number): string {
	return `Repeat the ${missed === 1 ? 'one' : missed} you missed`;
}

/** The cards that cannot be asked. Empty if there are none. */
export function unansweredText(unanswered: number): string {
	if (unanswered === 0) return '';
	return unanswered === 1 ? '1 card is left out because it has no answer yet.' : `${unanswered} cards are left out because they have no answer yet.`;
}

/** The time left to answer. */
export function secondsText(ms: number): string {
	return `${Math.ceil(ms / 1000)} s`;
}
