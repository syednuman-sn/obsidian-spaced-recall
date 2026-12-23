import { randomBlockId } from '../cards/blockIds';

/** Local storage key for this device's ID. Local storage is not synced between devices. */
export const DEVICE_ID_KEY = 'spaced-recall-device-id';

const VALID = /^[a-z0-9-]{4,64}$/;

/**
 * Returns this device's ID, creating it on first use. It names the device's
 * review log, so it must stay the same on this device and differ from every
 * other device that syncs the vault.
 */
export function getDeviceId(
	load: (key: string) => unknown,
	save: (key: string, value: string) => void,
	random: () => number = Math.random,
): string {
	const stored = load(DEVICE_ID_KEY);
	if (typeof stored === 'string' && VALID.test(stored)) return stored;
	const id = `${randomBlockId(random)}${randomBlockId(random)}`;
	save(DEVICE_ID_KEY, id);
	return id;
}
