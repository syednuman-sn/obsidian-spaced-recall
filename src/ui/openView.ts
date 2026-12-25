import type { App, Plugin } from 'obsidian';
import type { ReviewScope } from '../review/scope';

export const REVIEW_VIEW_TYPE = 'spaced-recall-review';
export const REVIEW_ICON = 'brain';

export const PRACTICE_VIEW_TYPE = 'spaced-recall-practice';
export const PRACTICE_ICON = 'dumbbell';

export const DASHBOARD_VIEW_TYPE = 'spaced-recall-dashboard';
export const DASHBOARD_ICON = 'gauge';

/** Goes to the tab with this view, or opens one. The view gets `state` in both cases. */
async function openView({ workspace }: App, type: string, state?: Record<string, unknown>): Promise<void> {
	const open = workspace.getLeavesOfType(type)[0];
	const leaf = open ?? workspace.getLeaf('tab');
	if (!open || state) await leaf.setViewState({ type, active: true, state });
	await workspace.revealLeaf(leaf);
	workspace.setActiveLeaf(leaf, { focus: true });
}

/** Opens the review pane. If it is open already, it stays with its cards unless `scope` asks for others. */
export function openReview({ app }: Plugin, scope?: ReviewScope): Promise<void> {
	return openView(app, REVIEW_VIEW_TYPE, scope && { ...scope });
}

/** Opens the practice pane. If it is open already, it stays as it is unless `scope` asks for other cards. */
export function openPractice({ app }: Plugin, scope?: ReviewScope): Promise<void> {
	return openView(app, PRACTICE_VIEW_TYPE, scope && { ...scope });
}

export function openDashboard({ app }: Plugin): Promise<void> {
	return openView(app, DASHBOARD_VIEW_TYPE);
}
