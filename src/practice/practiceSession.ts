import type { CardIndex } from '../cards/cardIndex';
import { looksSame } from '../review/cardText';
import { findPracticeCard, PracticeCard } from './practiceCards';
import { shuffled } from './shuffled';

/** How long answers are ignored after the time ran out, as a key pressed then was meant to show the answer. */
const TIME_UP_PAUSE_MS = 600;

/**
 * Practice with the cards that the user chose: asks each of them once, in
 * random order. It is only given the cards, so it has no way to change review
 * history, due dates or statistics.
 */
export class PracticeSession {
	/** The card on screen. Null before the start and once the round is over. */
	current: PracticeCard | null = null;
	revealed = false;
	/** Time left to answer in milliseconds. Null without a time limit, and for a card that the user went back to. */
	timeLeft: number | null = null;
	/** True while the answer is shown because the time ran out. */
	isTimeUp = false;
	private timeUpAt = 0;
	/** What `timeLeft` starts at for each question. */
	limit: number | null = null;
	/** All the cards that were chosen. */
	private chosen: string[] = [];
	/** The cards of this round, in the order to ask them. As many of them are done as there are answers. */
	private order: string[] = [];
	private answers: { key: string; knew: boolean }[] = [];
	private hasEnded = false;

	constructor(
		private readonly index: CardIndex,
		private readonly random: () => number = Math.random,
		private readonly clock: () => number = () => Date.now(),
	) {}

	/** How many cards of this round were answered. */
	get answered(): number {
		return this.answers.length;
	}

	/** How many of those the user knew. */
	get knew(): number {
		return this.answers.filter(({ knew }) => knew).length;
	}

	/** The cards that the user did not know, as far as they still exist. */
	get missed(): string[] {
		return this.answers.filter(({ key, knew }) => !knew && this.find(key)).map(({ key }) => key);
	}

	/** True after an early end, while there are cards left that `goBack` can go on with. */
	get isCutShort(): boolean {
		return this.hasEnded && this.order.length > this.answers.length;
	}

	/** Which card of this round is on screen, counted from 1. */
	get progress(): { position: number; total: number } {
		return { position: this.answers.length + 1, total: this.order.length };
	}

	/** Starts with these cards, with `limit` milliseconds for each question, or as long as it takes. */
	start(keys: string[], limit: number | null = null): void {
		this.chosen = keys;
		this.limit = limit;
		this.startRound(keys);
	}

	/** Starts a round with only the cards that were missed in this one. */
	repeatMissed(): void {
		this.startRound(this.missed);
	}

	/** Starts a round with all the cards that were chosen. */
	startOver(): void {
		this.startRound(this.chosen);
	}

	/** Ends the round before all its cards were asked. */
	end(): void {
		this.hasEnded = true;
		this.showNext();
	}

	/** Forgets the cards and the answers. */
	clear(): void {
		this.start([]);
	}

	reveal(): void {
		if (this.current) this.revealed = true;
	}

	/** Lets time pass. Shows the answer when there is none left, and returns true at that moment. */
	pass(ms: number): boolean {
		if (!this.current || this.revealed || this.timeLeft === null) return false;
		this.timeLeft = Math.max(this.timeLeft - ms, 0);
		if (this.timeLeft > 0) return false;
		this.revealed = true;
		this.isTimeUp = true;
		this.timeUpAt = this.clock();
		return true;
	}

	/** Takes note of whether the user knew the answer, and moves on. Returns false, doing nothing, before it is shown and just after the time ran out. */
	answer(knew: boolean): boolean {
		if (!this.current || !this.revealed) return false;
		if (this.isTimeUp && this.clock() < this.timeUpAt + TIME_UP_PAUSE_MS) return false;
		this.answers.push({ key: this.current.key, knew });
		this.showNext();
		return true;
	}

	/** Goes back to the card that was answered last, with its answer shown. After an early end, goes on instead. Returns false if there is nothing to go back to. */
	goBack(): boolean {
		const last = this.hasEnded ? undefined : this.answers.pop();
		if (!last && !this.hasEnded) return false;
		this.hasEnded = false;
		this.showNext();
		if (last && last.key === this.current?.key) {
			this.revealed = true;
			this.timeLeft = null;
		}
		return true;
	}

	/** Catches up with changed notes. Returns whether there is something different to show. */
	refresh(): boolean {
		const { current, order } = this;
		const now = this.lookUp();
		if (now?.key !== current?.key) {
			this.showNext();
			return true;
		}
		this.current = now;
		return this.order.length !== order.length || (now !== null && current !== null && !looksSame(current.card, now.card));
	}

	private startRound(keys: string[]): void {
		this.order = shuffled(keys, this.random);
		this.answers = [];
		this.hasEnded = false;
		this.showNext();
	}

	private showNext(): void {
		this.current = this.lookUp();
		this.revealed = false;
		this.isTimeUp = false;
		this.timeLeft = this.limit;
	}

	/** The next card without an answer. Leaves out cards that can no longer be asked. */
	private lookUp(): PracticeCard | null {
		const done = this.answers.length;
		this.order = this.order.filter((key, i) => i < done || this.find(key));
		const key = this.hasEnded ? undefined : this.order[done];
		return key === undefined ? null : this.find(key);
	}

	private find(key: string): PracticeCard | null {
		return findPracticeCard(this.index, key);
	}
}
