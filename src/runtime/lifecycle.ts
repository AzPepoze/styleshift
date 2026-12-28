import { logger } from "#shared/logger";
import { updateAllUiComponents } from "#ui/window/windowFactory";
import { updateStyleShiftItems } from "./settings/registry/items";
import { names } from "./names";

// ============================
// State
// ============================

export let isExtensionReady = false;

/** Hidden page container that holds the UI windows. */
export const styleshiftContainer: HTMLElement = document.createElement("div");
styleshiftContainer.className = `${names.cssPrefix}-station`;
styleshiftContainer.style.display = "none";

export function markExtensionReady(): void {
	isExtensionReady = true;
}

// ============================
// Main logic
// ============================

export async function refreshExtensionState(): Promise<void> {
	logger.info("lifecycle", "Refreshing extension state...");
	await updateStyleShiftItems();
	await updateAllUiComponents();
}
