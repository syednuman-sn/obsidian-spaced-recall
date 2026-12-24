// Minimal stand-in for the `obsidian` module, which only exists inside the
// app. Extend it as later phases need more of the API in unit tests.

export interface EventRef {
	off: () => void;
}

export class Component {
	private children: Component[] = [];
	private cleanups: (() => void)[] = [];
	loaded = false;
	load(): void {
		this.loaded = true;
		this.onload();
		for (const child of this.children) child.load();
	}
	onload(): void {}
	unload(): void {
		for (const child of this.children) child.unload();
		for (const fn of this.cleanups.splice(0)) fn();
		this.onunload();
		this.loaded = false;
	}
	onunload(): void {}
	addChild<T extends Component>(child: T): T {
		this.children.push(child);
		if (this.loaded) child.load();
		return child;
	}
	register(fn: () => void): void {
		this.cleanups.push(fn);
	}
	registerEvent(ref: EventRef): void {
		this.cleanups.push(() => ref.off());
	}
	registerInterval(id: number): number {
		this.cleanups.push(() => window.clearInterval(id));
		return id;
	}
}

export class Plugin extends Component {
	private data: unknown = null;
	commands: { id: string; name: string }[] = [];
	settingTabs: unknown[] = [];
	constructor(
		public app: unknown,
		public manifest: { id: string; dir?: string },
	) {
		super();
	}
	loadData(): Promise<unknown> {
		return Promise.resolve(this.data);
	}
	saveData(data: unknown): Promise<void> {
		this.data = data;
		return Promise.resolve();
	}
	addCommand(command: { id: string; name: string }): void {
		this.commands.push(command);
	}
	registerView(): void {}
	addRibbonIcon(): void {}
	addSettingTab(tab: unknown): void {
		this.settingTabs.push(tab);
	}
}

export class TAbstractFile {
	constructor(public path: string) {}
}

export class TFile extends TAbstractFile {
	stat = { ctime: 0, mtime: 0, size: 0 };
	get basename(): string {
		const name = this.path.slice(this.path.lastIndexOf('/') + 1);
		return name.replace(/\.[^.]*$/, '');
	}
	get extension(): string {
		const dot = this.path.lastIndexOf('.');
		return dot < 0 ? '' : this.path.slice(dot + 1);
	}
}

export class Notice {
	/** What the user was told, oldest first. */
	static shown: string[] = [];
	constructor(public message: string) {
		Notice.shown.push(message);
	}
}

export class PluginSettingTab {
	containerEl = {};
	constructor(
		public app: unknown,
		public plugin: unknown,
	) {}
}

// The screens are checked in Obsidian itself, so these only need to exist.
export class Setting {}
export class ToggleComponent {}
export class Modal {}
export class Menu {}
export class ItemView extends Component {}
export class MarkdownView {}
export class MarkdownRenderer {}
export class Scope {}
export function setIcon(): void {}

export function debounce<T extends unknown[]>(fn: (...args: T) => unknown): (...args: T) => void {
	return (...args: T) => void fn(...args);
}

export function parseFrontMatterTags(frontmatter: { tags?: string[] } | null): string[] | null {
	return frontmatter?.tags?.map((tag) => `#${tag}`) ?? null;
}
