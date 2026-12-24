import { afterEach, describe, expect, it, vi } from 'vitest';
import { Listeners } from '../src/utils/listeners';

afterEach(() => void vi.restoreAllMocks());

describe('Listeners', () => {
	it('calls the others even if one fails', () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const listeners = new Listeners();
		let calls = 0;
		listeners.add(() => {
			throw new Error('cannot draw');
		});
		listeners.add(() => calls++);
		listeners.notify();
		expect(calls).toBe(1);
		expect(logged).toHaveBeenCalledOnce();
	});
});
