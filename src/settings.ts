/** Settings saved in the plugin's data.json. Later phases add to this. */
export interface SpacedRecallSettings {
	/** Bumped when the settings shape changes, so old data can be migrated. */
	settingsVersion: number;
}

export const DEFAULT_SETTINGS: SpacedRecallSettings = {
	settingsVersion: 1,
};

/**
 * Merges saved data over the defaults. Unknown or malformed input falls back
 * to the defaults, so a corrupt data.json never stops the plugin loading.
 */
export function mergeSettings(saved: unknown): SpacedRecallSettings {
	if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) {
		return { ...DEFAULT_SETTINGS };
	}
	return { ...DEFAULT_SETTINGS, ...(saved as Partial<SpacedRecallSettings>) };
}
