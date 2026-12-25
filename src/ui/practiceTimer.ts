import type { Component } from 'obsidian';
import type { PracticeSession } from '../practice/practiceSession';
import { secondsText } from '../practice/practiceText';

const TICK_MS = 100;
/** A longer gap between two ticks means that the computer slept. That time does not count. */
const MAX_TICK_MS = 1000;
/** With less than this left, the timer stands out. */
const SHORT_MS = 5000;

/**
 * Shows the time left for the question on screen as the line that the answer
 * will appear under, and keeps it going. Time stands still while the pane is
 * not in view. `onTimeUp` is called once the session has shown the answer.
 */
export function renderTimer(parent: HTMLElement, owner: Component, session: PracticeSession, onTimeUp: () => void): void {
	const limit = session.limit ?? 1;
	const el = parent.createDiv({ cls: 'spaced-recall-timer', attr: { role: 'timer' } });
	el.createDiv({ cls: 'spaced-recall-timer-line' });
	const text = el.createSpan();
	const update = () => {
		const left = session.timeLeft ?? 0;
		el.setCssProps({ '--spaced-recall-time-left': String(left / limit) });
		el.toggleClass('is-short', left <= SHORT_MS);
		text.setText(session.isTimeUp ? 'Time is up' : secondsText(left));
	};
	update();
	if (session.revealed) return;

	let last = Date.now();
	owner.registerInterval(
		window.setInterval(() => {
			const now = Date.now();
			const passed = Math.min(now - last, MAX_TICK_MS);
			last = now;
			if (!el.isShown() || el.doc.hidden) return;
			if (session.pass(passed)) onTimeUp();
			else update();
		}, TICK_MS),
	);
}
