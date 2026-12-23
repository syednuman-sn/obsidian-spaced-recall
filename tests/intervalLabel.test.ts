import { expect, it } from 'vitest';
import { intervalLabel } from '../src/review/intervalLabel';

it('shows an interval in the largest unit that fits', () => {
	const min = 1 / 1440;
	const cases: [number, string][] = [
		[0.2 * min, '1 min'],
		[10 * min, '10 min'],
		[59.8 * min, '1 h'],
		[0.6, '14 h'],
		[0.99, '1 d'],
		[5, '5 d'],
		[45, '1.5 mo'],
		[61, '2 mo'],
		[364, '1 y'],
		[550, '1.5 y'],
	];
	for (const [days, label] of cases) expect(intervalLabel(days)).toBe(label);
});
