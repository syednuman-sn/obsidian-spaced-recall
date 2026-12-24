import { expect, it } from 'vitest';
import { plural } from '../src/utils/plural';

it('adds an s unless there is one', () => {
	expect([0, 1, 2].map((n) => plural(n, 'card'))).toEqual(['0 cards', '1 card', '2 cards']);
});
