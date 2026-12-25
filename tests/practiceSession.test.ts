import { describe, expect, it } from 'vitest';
import { parseSideKey } from '../src/cards/blockIds';
import { CardIndex } from '../src/cards/cardIndex';
import { indexNote } from '../src/cards/noteCards';
import { PracticeSession } from '../src/practice/practiceSession';
import { shuffled } from '../src/practice/shuffled';
import { DEFAULT_SETTINGS } from '../src/settings';

/** A fixed stream of numbers that looks random. The first ones follow the seed too closely, so they are left out. */
function stream(seed: number): () => number {
	let n = seed;
	const next = () => (n = (n * 16807) % 2147483647) / 2147483647;
	for (let i = 0; i < 5; i++) next();
	return next;
}

const TEXT = 'q1;;a1 ^one\nq2;;a2 ^two\nq3;;a3 ^three\nq4;;a4 ^four';

function setup(text = TEXT) {
	const index = new CardIndex();
	const setText = (next: string, path = 'a.md') =>
		index.setNote(path, indexNote(next, { path, title: 'a', tags: [], frontmatter: null, editedAt: 0 }, DEFAULT_SETTINGS));
	setText(text);
	const time = { now: 1000 };
	const session = new PracticeSession(index, stream(7), () => time.now);
	const keys = [...index.sides()].map(({ key }) => key);
	/** Shows the answer and says whether it was known. Returns the card's key. */
	const answer = (knew: boolean) => {
		const key = session.current?.key;
		session.reveal();
		expect(session.answer(knew)).toBe(true);
		return key;
	};
	return { index, setText, session, keys, answer, time };
}

describe('shuffled', () => {
	const keys = ['a', 'b', 'b:rev', 'c', 'c:rev', 'd'];

	it('gives every card once, in an order that differs from time to time', () => {
		const orders = Array.from({ length: 20 }, (_, i) => shuffled(keys, stream(i + 1)));
		for (const order of orders) expect([...order].sort()).toEqual([...keys].sort());
		expect(new Set(orders.map((order) => order.join())).size).toBeGreaterThan(10);
		expect(keys).toEqual(['a', 'b', 'b:rev', 'c', 'c:rev', 'd']);
	});

	it('can put any card in any place', () => {
		const orders = Array.from({ length: 300 }, (_, i) => shuffled(['a', 'b', 'c'], stream(i + 1)).join(''));
		expect([...new Set(orders)].sort()).toEqual(['abc', 'acb', 'bac', 'bca', 'cab', 'cba']);
	});

	it('keeps the two directions of a card apart, as one gives away the other', () => {
		for (let seed = 1; seed < 200; seed++) {
			for (const some of [keys, ['a', 'b', 'b:rev'], ['b', 'b:rev', 'c', 'c:rev']]) {
				const blocks = shuffled(some, stream(seed)).map((key) => parseSideKey(key).blockId);
				expect(blocks.filter((id, i) => id === blocks[i - 1])).toEqual([]);
			}
		}
	});

	it('copes with only the two directions of one card, and with nothing', () => {
		expect(shuffled(['b', 'b:rev'], stream(3)).sort()).toEqual(['b', 'b:rev']);
		expect(shuffled([], stream(3))).toEqual([]);
	});
});

describe('PracticeSession', () => {
	it('has no card before it starts, nor when there are none', () => {
		const { session } = setup();
		expect(session.current).toBeNull();
		session.start([]);
		expect(session).toMatchObject({ current: null, answered: 0 });
	});

	it('asks every card once and counts along', () => {
		const { session, keys, answer } = setup();
		session.start(keys);
		const seen: unknown[] = [];
		for (let i = 1; i <= 4; i++) {
			expect(session.progress).toEqual({ position: i, total: 4 });
			seen.push(answer(true));
		}
		expect(seen.sort()).toEqual([...keys].sort());
		expect(session).toMatchObject({ current: null, answered: 4, knew: 4, missed: [] });
	});

	it('takes no answer before the right one is shown', () => {
		const { session, keys } = setup();
		session.start(keys);
		const first = session.current;
		expect(session.revealed).toBe(false);
		expect(session.answer(true)).toBe(false);
		expect(session).toMatchObject({ current: first, answered: 0 });
	});

	it('repeats only the cards that were missed, until there are none', () => {
		const { session, keys, answer } = setup();
		session.start(keys);
		const missed = [answer(false), answer(true), answer(false), answer(true)].filter((_, i) => i % 2 === 0);
		expect(session).toMatchObject({ answered: 4, knew: 2, missed });

		session.repeatMissed();
		expect(session).toMatchObject({ progress: { position: 1, total: 2 }, answered: 0, revealed: false });
		expect([answer(true), answer(true)].sort()).toEqual([...missed].sort());
		expect(session).toMatchObject({ current: null, answered: 2, knew: 2, missed: [] });
	});

	it('can start over with all the chosen cards, also after repeating some', () => {
		const { session, keys, answer } = setup();
		session.start(keys);
		for (let i = 0; i < 4; i++) answer(i > 0);
		session.repeatMissed();
		answer(true);
		session.startOver();
		expect(session).toMatchObject({ progress: { position: 1, total: 4 }, answered: 0 });
	});

	it('goes back to the last card with its answer shown, to answer it again', () => {
		const { session, keys, answer } = setup();
		session.start(keys);
		expect(session.goBack()).toBe(false);
		const first = answer(false);
		session.reveal();
		expect(session.goBack()).toBe(true);
		expect(session).toMatchObject({ current: { key: first }, revealed: true, answered: 0, progress: { position: 1, total: 4 } });
		expect(session.answer(true)).toBe(true);
		for (let i = 0; i < 3; i++) answer(true);
		expect(session).toMatchObject({ current: null, knew: 4, missed: [] });

		// Also from the end.
		expect(session.goBack()).toBe(true);
		expect(session).toMatchObject({ answered: 3, revealed: true });
	});

	it('can be ended early, and taken up again where it was', () => {
		const { session, keys, answer } = setup();
		session.start(keys);
		answer(true);
		const second = session.current?.key;
		expect(session.isCutShort).toBe(false);
		session.end();
		expect(session).toMatchObject({ current: null, answered: 1, knew: 1, isCutShort: true });
		expect(session.goBack()).toBe(true);
		expect(session.isCutShort).toBe(false);
		expect(session).toMatchObject({ current: { key: second }, revealed: false, answered: 1, progress: { position: 2, total: 4 } });
	});

	it('forgets everything when it is cleared', () => {
		const { session, keys, answer } = setup();
		session.start(keys);
		answer(true);
		session.clear();
		expect(session).toMatchObject({ current: null, answered: 0 });
		expect(session.goBack()).toBe(false);
	});

	describe('when notes change', () => {
		const editable = () => {
			const all = setup();
			all.session.start(all.keys);
			const key = all.session.current?.key ?? '';
			const line = TEXT.split('\n').find((text) => text.endsWith(`^${key}`)) ?? '';
			return { ...all, key, line };
		};

		it('shows the new text of the card on screen, and says that there is something to show', () => {
			const { session, setText, line } = editable();
			session.reveal();
			expect(session.refresh()).toBe(false);
			setText(TEXT.replace(line, line.replace(';;a', ';;better a')));
			expect(session.refresh()).toBe(true);
			expect(session.current?.card.back).toMatch(/^better a/);
			expect(session.revealed).toBe(true);
		});

		it('goes on to the next card if the one on screen is gone', () => {
			const { session, setText, key, line } = editable();
			session.reveal();
			setText(TEXT.replace(line, ''));
			expect(session.refresh()).toBe(true);
			expect(session.current?.key).not.toBe(key);
			expect(session).toMatchObject({ revealed: false, progress: { position: 1, total: 3 } });
		});

		it('leaves out cards that are gone or have lost their answer by the time they come up', () => {
			const { session, setText, line, answer } = editable();
			const [other = '', ...rest] = TEXT.split('\n').filter((text) => text !== line);
			setText([line, other.replace(/;;a\d/, ';;'), ...rest].join('\n'));
			expect(session.refresh()).toBe(true);
			expect(session.progress).toEqual({ position: 1, total: 3 });
			for (let i = 0; i < 3; i++) answer(false);
			expect(session.current).toBeNull();

			setText('');
			expect(session.refresh()).toBe(false);
			expect(session).toMatchObject({ answered: 3, missed: [] });
		});

		it('asks the reverse side of a card only while it has one', () => {
			const { session, setText, keys } = setup('q;;;a ^one');
			expect(keys).toEqual(['one', 'one:rev']);
			session.start(['one:rev']);
			expect(session.current).toMatchObject({ side: 'reverse' });
			setText('q;;a ^one');
			expect(session.refresh()).toBe(true);
			expect(session.current).toBeNull();
		});
	});

	describe('with a time limit', () => {
		it('has none unless it is given one', () => {
			const { session, keys } = setup();
			session.start(keys);
			expect(session.timeLeft).toBeNull();
			expect(session.pass(1_000_000)).toBe(false);
			expect(session.revealed).toBe(false);
		});

		it('shows the answer once the time is up, and says so once', () => {
			const { session, keys } = setup();
			session.start(keys, 15_000);
			expect(session.timeLeft).toBe(15_000);
			expect(session.pass(14_000)).toBe(false);
			expect(session).toMatchObject({ revealed: false, timeLeft: 1000, isTimeUp: false });
			expect(session.pass(1500)).toBe(true);
			expect(session).toMatchObject({ revealed: true, timeLeft: 0, isTimeUp: true });
			expect(session.pass(1000)).toBe(false);
		});

		it('gives every question the full time, and stops it when the answer is shown', () => {
			const { session, keys, answer } = setup();
			session.start(keys, 15_000);
			session.pass(9000);
			session.reveal();
			session.pass(9000);
			expect(session).toMatchObject({ timeLeft: 6000, isTimeUp: false });
			answer(false);
			expect(session.timeLeft).toBe(15_000);
			for (let i = 0; i < 3; i++) answer(true);
			session.repeatMissed();
			expect(session.timeLeft).toBe(15_000);
		});

		it('ignores an answer right after the time ran out, as the key was pressed to see the answer', () => {
			const { session, keys, time } = setup();
			session.start(keys, 5000);
			session.pass(5000);
			time.now += 300;
			expect(session.answer(true)).toBe(false);
			time.now += 400;
			expect(session.answer(true)).toBe(true);
			expect(session.isTimeUp).toBe(false);
			// Not after the user has asked for the answer.
			session.reveal();
			expect(session.answer(true)).toBe(true);
		});

		it('has none for a card that the user went back to, and starts anew for the next one', () => {
			const { session, keys, answer } = setup();
			session.start(keys, 5000);
			answer(true);
			session.pass(2000);
			session.goBack();
			expect(session.timeLeft).toBeNull();
			expect(session.pass(9000)).toBe(false);
			expect(session.isTimeUp).toBe(false);
			expect(session.answer(true)).toBe(true);
			expect(session.timeLeft).toBe(5000);
		});
	});
});
