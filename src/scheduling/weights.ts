import { clipFSRS6Parameters, migrateFSRS6Parameters } from 'ts-fsrs/models/fsrs-6';
import { clipFSRS7Parameters, FSRS7_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-7';

export type ModelVersion = 'FSRS-6' | 'FSRS-7';

/** The published FSRS-7 weights, used until the user pastes their own. */
export const DEFAULT_WEIGHTS: number[] = [...FSRS7_DEFAULT_WEIGHTS];

/** Optimizers round what they print, so a weight may sit this far past its limit. */
const ROUNDING = 0.001;

export type ParsedWeights = { ok: true; weights: number[] } | { ok: false; error: string };

/**
 * The model a set of weights belongs to. FSRS-7 has 34 and shares nothing
 * with older versions. FSRS-6 has 21, and takes FSRS-5 (19) and FSRS-4.5 (17)
 * weights after a conversion that ts-fsrs does itself.
 */
export function modelForWeights(weights: readonly number[]): ModelVersion {
	return weights.length === 34 ? 'FSRS-7' : 'FSRS-6';
}

/** Returns what is wrong with `weights`, or null if a scheduler can use them. */
function problemWith(weights: number[]): string | null {
	if (![17, 19, 21, 34].includes(weights.length)) {
		return `Found ${weights.length} weights. FSRS uses 34 (version 7), 21 (version 6), 19 (version 5) or 17 (version 4.5).`;
	}
	const converted = weights.length === 34 ? weights : migrateFSRS6Parameters(weights);
	const allowed = weights.length === 34 ? clipFSRS7Parameters(converted) : clipFSRS6Parameters(converted);
	// Only the weights that were given: the ones a conversion adds are always usable.
	const bad = weights.findIndex((_, i) => !(Math.abs((converted[i] ?? 0) - (allowed[i] ?? 0)) <= ROUNDING));
	return bad < 0 ? null : `Weight ${bad + 1} (${weights[bad]}) is out of range.`;
}

/** Reads weights pasted from Anki or an optimizer. Empty text means the defaults. */
export function parseWeights(text: string): ParsedWeights {
	const parts = text.split(/[\s,;[\]]+/).filter((p) => p !== '');
	if (parts.length === 0) return { ok: true, weights: [...DEFAULT_WEIGHTS] };
	const weights: number[] = [];
	for (const part of parts) {
		const value = Number(part);
		if (!Number.isFinite(value)) return { ok: false, error: `"${part}" is not a number.` };
		weights.push(value);
	}
	const error = problemWith(weights);
	return error === null ? { ok: true, weights } : { ok: false, error };
}

/** Checks weights read from data.json. */
export function isUsableWeights(value: unknown): value is number[] {
	return Array.isArray(value) && value.every((w) => typeof w === 'number' && Number.isFinite(w)) && problemWith(value as number[]) === null;
}
