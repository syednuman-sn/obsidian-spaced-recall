/** A number with its noun, such as `1 card` or `3 cards`. */
export function plural(n: number, noun: string): string {
	return `${n} ${noun}${n === 1 ? '' : 's'}`;
}
