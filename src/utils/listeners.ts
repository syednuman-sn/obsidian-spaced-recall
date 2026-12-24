/** Functions to call after each change to something. */
export class Listeners {
	private readonly all = new Set<() => void>();

	/** Returns a function that stops `listener` from being called. */
	add(listener: () => void): () => void {
		this.all.add(listener);
		return () => this.all.delete(listener);
	}

	/** One that fails does not stop the others, or whatever made the change. */
	notify(): void {
		for (const listener of this.all) {
			try {
				listener();
			} catch (error) {
				console.error('Spaced Recall: could not show a change', error);
			}
		}
	}
}
