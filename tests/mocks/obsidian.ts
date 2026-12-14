// Minimal stand-in for the `obsidian` module, which only exists inside the
// app. Extend it as later phases need more of the API in unit tests.
export class Plugin {
	private data: unknown = null;
	constructor(
		public app: unknown,
		public manifest: unknown,
	) {}
	loadData(): Promise<unknown> {
		return Promise.resolve(this.data);
	}
	saveData(data: unknown): Promise<void> {
		this.data = data;
		return Promise.resolve();
	}
}
