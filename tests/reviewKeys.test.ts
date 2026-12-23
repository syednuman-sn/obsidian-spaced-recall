import { describe, expect, it } from 'vitest';
import { keyAction } from '../src/review/keys';

const press = (key: string, over: Partial<KeyboardEvent> = {}) => ({ key, code: '', ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...over });

describe('keyAction', () => {
	it('shows the answer with space or enter, then grades Good', () => {
		for (const key of [' ', 'Enter']) {
			expect(keyAction(press(key), { revealed: false, buttons: 4 })).toEqual({ type: 'reveal' });
			expect(keyAction(press(key), { revealed: true, buttons: 4 })).toEqual({ type: 'grade', rating: 3 });
		}
	});
	it('grades by button position', () => {
		const at = (n: string, buttons: 2 | 4) => keyAction(press(n), { revealed: true, buttons });
		expect(['1', '2', '3', '4'].map((n) => at(n, 4))).toEqual([1, 2, 3, 4].map((rating) => ({ type: 'grade', rating })));
		expect([at('1', 2), at('2', 2), at('3', 2)]).toEqual([{ type: 'grade', rating: 1 }, { type: 'grade', rating: 3 }, null]);
	});
	it('reads digits by key position, for layouts where they need Shift', () => {
		expect(keyAction(press('é', { code: 'Digit2' }), { revealed: true, buttons: 4 })).toEqual({ type: 'grade', rating: 2 });
	});
	it('does not grade before the answer is shown', () => {
		expect(keyAction(press('3'), { revealed: false, buttons: 4 })).toBeNull();
	});
	it('opens the note and toggles context at any time', () => {
		expect(keyAction(press('e'), { revealed: false, buttons: 4 })).toEqual({ type: 'edit' });
		expect(keyAction(press('C'), { revealed: true, buttons: 4 })).toEqual({ type: 'context' });
	});
	it('ignores shortcuts and held keys, so holding space never grades', () => {
		expect(keyAction(press('c', { ctrlKey: true }), { revealed: true, buttons: 4 })).toBeNull();
		expect(keyAction(press(' ', { repeat: true }), { revealed: true, buttons: 4 })).toBeNull();
	});
});
