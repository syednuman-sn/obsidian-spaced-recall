export const DAY_MS = 86_400_000;

/** A number for the local calendar day that `t` falls on. Consecutive days differ by one. */
export function localDay(t: number): number {
	const d = new Date(t);
	return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}
