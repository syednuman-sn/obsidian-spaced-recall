import { describe, expect, it } from 'vitest';
import { keyAction } from '../src/review/keys';

const press = (key: string, over: Partial<KeyboardEvent> = {}) => ({ key, code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...over });

const question = { asking: true, revealed: false, buttons: 4 } as const;
const answer = { ...question, revealed: true };

describe('keyAction', () => {
	it('shows the answer with space or enter, then grades Good', () => {
		for (const key of [' ', 'Enter']) {
			expect(keyAction(press(key), question)).toEqual({ type: 'reveal' });
			expect(keyAction(press(key), answer)).toEqual({ type: 'grade', rating: 3 });
		}
	});
	it('grades by button position', () => {
		const at = (n: string, buttons: 2 | 4) => keyAction(press(n), { ...answer, buttons });
		expect(['1', '2', '3', '4'].map((n) => at(n, 4))).toEqual([1, 2, 3, 4].map((rating) => ({ type: 'grade', rating })));
		expect([at('1', 2), at('2', 2), at('3', 2)]).toEqual([{ type: 'grade', rating: 1 }, { type: 'grade', rating: 3 }, null]);
	});
	it('reads digits by key position, for layouts where they need Shift', () => {
		expect(keyAction(press('é', { code: 'Digit2' }), answer)).toEqual({ type: 'grade', rating: 2 });
	});
	it('does not grade before the answer is shown', () => {
		expect(keyAction(press('3'), question)).toBeNull();
	});
	it('opens the note and toggles context at any time', () => {
		expect(keyAction(press('e'), question)).toEqual({ type: 'edit' });
		expect(keyAction(press('C'), answer)).toEqual({ type: 'context' });
	});
	it('ignores shortcuts and held keys, so holding space never grades', () => {
		expect(keyAction(press('c', { ctrlKey: true }), answer)).toBeNull();
		expect(keyAction(press(' ', { repeat: true }), answer)).toBeNull();
	});
	it('opens the deck and filter menus, also when there is no card', () => {
		for (const state of [question, answer, { ...question, asking: false }]) {
			expect(keyAction(press('d'), state)).toEqual({ type: 'deck' });
			expect(keyAction(press('F'), state)).toEqual({ type: 'filter' });
		}
	});
	it('takes back a grade with U or the usual undo shortcut, also when there is no card', () => {
		for (const state of [question, answer, { ...question, asking: false }]) {
			for (const undo of [press('u'), press('z', { ctrlKey: true }), press('z', { metaKey: true })]) {
				expect(keyAction(undo, state)).toEqual({ type: 'undo' });
			}
		}
		expect(keyAction(press('z', { ctrlKey: true, repeat: true }), answer)).toBeNull();
		expect(keyAction(press('Z', { ctrlKey: true, shiftKey: true }), answer)).toBeNull();
		expect(keyAction(press('z'), answer)).toBeNull();
	});
	it('does nothing else without a card', () => {
		expect([' ', 'c', 'e', '1'].map((key) => keyAction(press(key), { ...question, asking: false }))).toEqual([null, null, null, null]);
	});
});
