import { parseSideKey } from '../cards/blockIds';

/** Mixes the keys of cards. The two directions of a card do not follow each other, as one gives away the other. */
export function shuffled(keys: readonly string[], random: () => number): string[] {
	const left = keys
		.map((key) => ({ key, blockId: parseSideKey(key).blockId, rank: random() }))
		.sort((a, b) => a.rank - b.rank);
	const order: typeof left = [];
	while (left.length > 0) {
		const last = order[order.length - 1]?.blockId;
		const next = left.findIndex(({ blockId }) => blockId !== last);
		order.push(...left.splice(Math.max(next, 0), 1));
	}
	// At the very end there can be nothing left to put between them.
	const [a, b] = order.slice(-2);
	if (order.length > 2 && a?.blockId === b?.blockId) order.unshift(...order.splice(-1));
	return order.map(({ key }) => key);
}
