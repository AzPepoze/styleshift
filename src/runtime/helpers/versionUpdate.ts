import { createNotification } from "./notifications";
import { getRootValue, saveRootValue } from "../storage/manager";
import { getPlatform } from "../../platform/platform";

/**
 * Displays a notification informing the user that the extension was updated.
 * Uses the existing createNotification function with 128.png as the icon.
 */
export async function showExtensionUpdateNotification(version?: string): Promise<void> {
	const currentVersion = version || getPlatform().version;
	await createNotification({
		icon: "128.png",
		title: "Extension Updated",
		content: `Updated to version v${currentVersion}`,
		timeout: 5000,
	});
}

/**
 * Checks if the extension was updated since last launch.
 * Records the version and notifies.
 */
export async function checkAndShowUpdateNotification(): Promise<void> {
	const currentVersion = getPlatform().version;
	if (!currentVersion) return;

	const lastSeenVersion = await getRootValue("lastSeenVersion");

	if (lastSeenVersion === currentVersion) return;

	await saveRootValue("lastSeenVersion", currentVersion);

	if (lastSeenVersion) {
		await showExtensionUpdateNotification(currentVersion);
	}
}
