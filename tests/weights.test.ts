import { describe, expect, it } from 'vitest';
import { FSRS6_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-6';
import { DEFAULT_WEIGHTS, isUsableWeights, modelForWeights, parseWeights } from '../src/scheduling/weights';

/** The published FSRS-5 defaults, as older Anki versions export them. */
const FSRS5 = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];

describe('parseWeights', () => {
	it.each([
		['commas', (w: readonly number[]) => w.join(', ')],
		['brackets', (w: readonly number[]) => `[${w.join(', ')}]`],
		['lines', (w: readonly number[]) => w.join('\n')],
		['a trailing comma', (w: readonly number[]) => `${w.join(',')},`],
	])('reads weights written with %s', (_name, format) => {
		expect(parseWeights(format(FSRS6_DEFAULT_WEIGHTS))).toEqual({ ok: true, weights: [...FSRS6_DEFAULT_WEIGHTS] });
	});

	it('goes back to the defaults when the text is empty', () => {
		expect(parseWeights('  ')).toEqual({ ok: true, weights: DEFAULT_WEIGHTS });
	});

	it('accepts older FSRS-5 weights', () => {
		expect(parseWeights(FSRS5.join(','))).toEqual({ ok: true, weights: FSRS5 });
	});

	it('names the text that is not a number', () => {
		expect(parseWeights('0.1, abc')).toEqual({ ok: false, error: '"abc" is not a number.' });
	});

	it('says how many weights it found when the count is wrong', () => {
		const result = parseWeights('1, 2, 3');
		expect(result).toMatchObject({ ok: false });
		expect(result.ok ? '' : result.error).toContain('Found 3 weights');
	});

	it('names a weight outside the range the model allows', () => {
		const weights = [...FSRS6_DEFAULT_WEIGHTS];
		weights[4] = 99;
		expect(parseWeights(weights.join(','))).toEqual({ ok: false, error: 'Weight 5 (99) is out of range.' });
	});
});

describe('modelForWeights', () => {
	it('uses FSRS-7 for 34 weights and FSRS-6 for the older sets', () => {
		expect(modelForWeights(DEFAULT_WEIGHTS)).toBe('FSRS-7');
		expect(modelForWeights(FSRS6_DEFAULT_WEIGHTS)).toBe('FSRS-6');
		expect(modelForWeights(FSRS5)).toBe('FSRS-6');
	});
});

describe('isUsableWeights', () => {
	it('rejects anything a scheduler cannot be built from', () => {
		expect(isUsableWeights(DEFAULT_WEIGHTS)).toBe(true);
		for (const bad of [null, 'x', [], [1, 2], DEFAULT_WEIGHTS.map(String), DEFAULT_WEIGHTS.map(() => NaN)]) {
			expect(isUsableWeights(bad)).toBe(false);
		}
	});
});
