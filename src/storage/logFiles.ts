import { folderOf } from '../cards/decks';

/**
 * The review logs are ordinary files in the vault, so they stay when the
 * plugin is deleted and any sync tool can carry them. They are found by name,
 * so the user can rename and move their folder like any other.
 */

/** The folder for the first log in a vault. */
const HISTORY_FOLDER = 'Spaced Recall history';

/** Sync tools add something to the name when they keep two copies of a file, so more may follow the device ID. */
const LOG_NAME = /^spaced-recall-([a-z0-9-]+).*\.jsonl$/;

function fileName(path: string): string {
	return path.slice(path.lastIndexOf('/') + 1);
}

/** The device a log belongs to, or null if the file is not a log. */
export function logDevice(path: string): string | null {
	return LOG_NAME.exec(fileName(path))?.[1] ?? null;
}

/**
 * The log a device writes to. If there are copies of it, that is the longest,
 * which has all the others have. A device without a log starts one beside the
 * logs of the other devices.
 */
export function ownLog(logs: string[], deviceId: string, sizeOf: (path: string) => number): string {
	const name = `spaced-recall-${deviceId}.jsonl`;
	const [own] = logs.filter((path) => fileName(path) === name).sort((a, b) => sizeOf(b) - sizeOf(a) || a.length - b.length);
	if (own !== undefined) return own;
	const folder = logs[0] === undefined ? HISTORY_FOLDER : folderOf(logs[0]);
	return folder === '' ? name : `${folder}/${name}`;
}
