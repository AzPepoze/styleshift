import { getPlatform } from "../../platform/platform";
import { names } from "../names";

/** True when the page runs in Firefox (keyboard shortcut help differs there). */
export function isFirefox(): boolean {
	return navigator.userAgent.toLowerCase().includes("firefox");
}

/** True on the extension's own settings page, where the UI is shown fullscreen. */
export function isInSettingsPage(): boolean {
	return getPlatform().isSettingsPage;
}

/** Storage key for this project's data. Every project id has its own key. */
export function getStorageKey(): string {
	return names.storageKey;
}
