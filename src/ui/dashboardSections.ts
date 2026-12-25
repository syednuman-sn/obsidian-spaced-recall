import { Component, setIcon } from 'obsidian';
import { NO_DECK } from '../cards/decks';
import { headline, shareText, timeText, workloadText } from '../dashboard/dashboardText';
import type { Overview, Stage } from '../dashboard/overview';
import type { Period } from '../dashboard/reviewStats';
import { deckLabel, shortDeckLabel } from '../decks/deckList';
import type SpacedRecallPlugin from '../main';
import { EVERYTHING } from '../review/scope';
import { renderMissingIds } from './missingIds';
import { openPractice, openReview } from './openView';

const PERIODS: [Period, string][] = [
	['today', 'Today'],
	['week', '7 days'],
	['month', '30 days'],
	['all', 'All time'],
];

const STAGES: [Stage, string][] = [
	['new', 'New'],
	['learning', 'Learning'],
	['review', 'In review'],
	['learned', 'Learned'],
	['paused', 'Paused'],
	['suspended', 'Suspended'],
];

/** What there is to do now, with a button to start, and one to practice instead. */
export function renderToday(parent: HTMLElement, owner: Component, plugin: SpacedRecallPlugin, data: Overview): void {
	const el = parent.createDiv({ cls: 'spaced-recall-today' });
	const text = el.createDiv();
	text.createEl('h2', { text: headline(data) });
	text.createEl('p', { text: workloadText(data) });
	if (data.due + data.fresh > 0) {
		const button = el.createEl('button', { cls: 'mod-cta', text: 'Review' });
		owner.registerDomEvent(button, 'click', () => void openReview(plugin, EVERYTHING));
	}
	if (data.cards.cards > 0) owner.registerDomEvent(el.createEl('button', { text: 'Practice' }), 'click', () => void openPractice(plugin));
	renderMissingIds(parent.createDiv({ cls: 'spaced-recall-missing' }), owner, plugin);
}

/** The decks, with what there is to do in each. Selecting one starts a review of it. */
export function renderDecks(parent: HTMLElement, owner: Component, plugin: SpacedRecallPlugin, { decks }: Overview): void {
	if (!decks.some(({ key }) => key !== NO_DECK)) return;
	const body = addTable(parent, ['Deck', 'Due', 'New', '']);
	body.addClass('spaced-recall-deck-rows');
	for (const deck of decks) {
		const row = body.createEl('tr');
		row.setCssProps({ '--spaced-recall-depth': String(deck.depth) });
		row.createEl('th', { text: shortDeckLabel(deck), attr: { scope: 'row' } });
		if (!deck.isOn) {
			row.addClass('is-off');
			row.createEl('td', { text: 'Off', attr: { colspan: 3 } });
			continue;
		}
		for (const n of [deck.due, deck.fresh]) addNumber(row, n);
		const button = row.createEl('td').createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': `Review ${deckLabel(deck)}` } });
		setIcon(button, 'play');
		// The button is for the keyboard. Its click ends up here too.
		owner.registerDomEvent(row, 'click', () => void openReview(plugin, { deck: deck.key, filter: 'all' }));
	}
}

/** What the user did up to now. */
export function renderStats(parent: HTMLElement, { stats, target }: Overview): void {
	if (stats.all.reviews === 0) return;
	parent.createEl('h3', { text: 'Your reviews' });
	const body = addTable(parent, ['', 'Reviews', 'Remembered', 'Time', 'New cards']);
	for (const [period, label] of PERIODS) {
		const { reviews, remembered, timeMs, newCards } = stats[period];
		const row = body.createEl('tr');
		row.createEl('th', { text: label, attr: { scope: 'row' } });
		addNumber(row, reviews);
		row.createEl('td', { text: shareText(remembered) });
		row.createEl('td', { text: timeText(timeMs) });
		addNumber(row, newCards);
	}
	addNote(parent, `Remembered is how often you still knew a card from an earlier day. Your target is ${Math.round(target * 100)}%.`);
}

/** How far the user is with the cards in the vault. */
export function renderStages(parent: HTMLElement, { stages, cards }: Overview): void {
	if (Object.values(stages).every((n) => n === 0)) return;
	parent.createEl('h3', { text: 'Your cards' });
	const list = parent.createEl('dl', { cls: 'spaced-recall-stages' });
	for (const [stage, label] of STAGES) {
		const n = stages[stage];
		if (n === 0 && (stage === 'paused' || stage === 'suspended')) continue;
		const item = list.createDiv();
		item.createEl('dt', { text: label });
		item.createEl('dd', { text: n.toLocaleString() });
	}
	const twice = cards.twoWay > 0 ? ' A reversed card counts twice, once for each direction.' : '';
	addNote(parent, `Learned cards come back after three weeks or more.${twice}`);
}

function addNote(parent: HTMLElement, text: string): void {
	parent.createEl('p', { cls: 'spaced-recall-note', text });
}

/** Adds a table with these column headings and returns its body. */
function addTable(parent: HTMLElement, headings: string[]): HTMLElement {
	const table = parent.createEl('table', { cls: 'spaced-recall-table' });
	const row = table.createEl('thead').createEl('tr');
	for (const text of headings) row.createEl(text === '' ? 'td' : 'th', { text, attr: text === '' ? {} : { scope: 'col' } });
	return table.createEl('tbody');
}

function addNumber(row: HTMLElement, n: number): void {
	row.createEl('td', { cls: n === 0 ? 'is-zero' : '', text: n.toLocaleString() });
}
