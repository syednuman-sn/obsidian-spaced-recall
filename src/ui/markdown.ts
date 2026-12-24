import { App, Component, MarkdownRenderer } from 'obsidian';

/** Renders text from the note at `path`, as Obsidian would show it there. `owner` cleans up what is in it, such as embeds. */
export function renderMarkdown(app: App, owner: Component, markdown: string, el: HTMLElement, path: string): void {
	el.addClass('markdown-rendered');
	owner.registerDomEvent(el, 'click', (evt) => followLink(app, evt, path));
	MarkdownRenderer.render(app, markdown, el, path, owner).catch((error: unknown) => {
		console.error('Spaced Recall: could not render a card', error);
		el.setText(markdown);
	});
}

/** Obsidian follows links only in its own views. */
function followLink(app: App, evt: MouseEvent, path: string): void {
	const link = (evt.target as HTMLElement).closest('a.internal-link');
	const href = link?.getAttribute('data-href') ?? link?.getAttribute('href');
	if (!href || evt.defaultPrevented) return;
	evt.preventDefault();
	void app.workspace.openLinkText(href, path, 'tab');
}
