import { parseSideKey } from '../cards/blockIds';
import type { CardIndex, IndexStats } from '../cards/cardIndex';
import type { IndexedCard } from '../cards/types';
import { DeckRow, listDecks } from '../decks/deckList';
import { isDeckOn, openDecks } from '../decks/deckRules';
import { cardText } from '../review/cardText';
import { Outlook, Snapshot } from '../review/outlook';
import { EVERYTHING } from '../review/scope';
import { localDay } from '../scheduling/days';
import { isLeech, Progress, progressOf } from '../scheduling/progress';
import type { ReviewScheduler } from '../scheduling/reviewScheduler';
import type { SpacedRecallSettings } from '../settings';
import type { ReviewStore } from '../storage/reviewStore';
import { Period, PeriodStats, reviewStats } from './reviewStats';

/** How many cards a review would ask now, within today's limits. */
interface Workload {
	/** Includes the cards in their learning steps, which come back within minutes. */
	due: number;
	fresh: number;
}

export interface DeckOverview extends Workload, Pick<DeckRow, 'key' | 'name' | 'depth'> {
	isOn: boolean;
}

export type Stage = Progress | 'paused' | 'suspended';

/** A card in one of the dashboard's lists. */
export interface ListedCard {
	key: string;
	question: string;
	/** True if the question is plain text, not Markdown. */
	isPlain: boolean;
	path: string;
	lapses: number;
}

/** Everything on the dashboard, as plain data. */
export interface Overview extends Workload {
	/** Cards that come due tomorrow. */
	tomorrow: number;
	/** Cards that come due in the next 7 days, tomorrow included. */
	week: number;
	decks: DeckOverview[];
	/** Counts cards. Everything else counts the two directions of a reversed card separately. */
	cards: IndexStats;
	stages: Record<Stage, number>;
	/** Cards that the user keeps forgetting, worst first. */
	leeches: ListedCard[];
	/** Newest first. */
	suspended: ListedCard[];
	stats: Record<Period, PeriodStats>;
	/** The target retention that applies unless a deck has its own. */
	target: number;
}

interface Sources {
	index: CardIndex;
	scheduler: ReviewScheduler;
	store: ReviewStore;
	settings: SpacedRecallSettings;
}

function workload({ groups: { steps, reviews, soon, fresh } }: Outlook): Workload {
	return { due: steps.length + reviews.length + soon.length, fresh: fresh.length };
}

function toListed(key: string, card: IndexedCard, lapses: number): ListedCard {
	const { question, plainQuestion: isPlain } = cardText(card, parseSideKey(key).side);
	return { key, question, isPlain, path: card.path, lapses };
}

/** Counts the cards by how far they are, and picks out those to look into. */
function sortOut({ index, scheduler, settings }: Sources): Pick<Overview, 'stages' | 'leeches' | 'suspended'> {
	const stages = { new: 0, learning: 0, review: 0, learned: 0, paused: 0, suspended: 0 };
	const leeches: ListedCard[] = [];
	const suspended: { at: number; card: ListedCard }[] = [];
	for (const { key, card } of index.sides()) {
		const history = scheduler.history(key);
		const schedule = scheduler.get(key);
		const listed = () => toListed(key, card, schedule.lapses);
		if (history?.suspended) {
			stages.suspended++;
			suspended.push({ at: history.lastEventAt, card: listed() });
		} else if (openDecks(card, settings.decks).length === 0) {
			stages.paused++;
		} else {
			stages[progressOf(schedule)]++;
			if (isLeech(schedule, settings.leechThreshold)) leeches.push(listed());
		}
	}
	leeches.sort((a, b) => b.lapses - a.lapses);
	suspended.sort((a, b) => b.at - a.at);
	return { stages, leeches, suspended: suspended.map(({ card }) => card) };
}

/** Works out what the dashboard shows. */
export function overview(sources: Sources, now: number): Overview {
	const { index, scheduler, store, settings } = sources;
	const snapshot = new Snapshot(index, scheduler, settings.decks, now);
	const decks = listDecks(index.allCards()).map((row) => ({
		key: row.key,
		name: row.name,
		depth: row.depth,
		isOn: isDeckOn(row, settings.decks),
		...workload(snapshot.look({ deck: row.key, filter: 'all' })),
	}));

	const today = localDay(now);
	const dueOn = scheduler.dueCounts();
	const comingDue = [1, 2, 3, 4, 5, 6, 7].map((days) => dueOn.get(today + days) ?? 0);

	return {
		...workload(snapshot.look(EVERYTHING)),
		tomorrow: comingDue[0] ?? 0,
		week: comingDue.reduce((sum, n) => sum + n, 0),
		decks,
		cards: index.stats(),
		...sortOut(sources),
		stats: reviewStats(store.histories(), now),
		target: settings.desiredRetention,
	};
}
