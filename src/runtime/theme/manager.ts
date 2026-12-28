import { getThemeSource } from "./themeSource";
import { findSave, getActiveSaveId, installStoreSave, listAllSaves, loadSave, findStoreSave, type Save } from "./saves";
import { getRootValue } from "../storage/manager";
import { logger } from "#shared/logger";

// ============================
// Helpers
// ============================

declare const IS_DEV: boolean;

function isLocalDevOrigin(origin: string): boolean {
	const isDevBuild = typeof IS_DEV !== "undefined" ? IS_DEV : false;
	return isDevBuild && (origin.startsWith("http://localhost:") || origin.startsWith("http://127.0.0.1:"));
}

// ============================
// Main logic
// ============================

/** True for the store origins of the project's theme source, and for local dev builds. */
export function validateOrigin(origin: string): boolean {
	const origins = getThemeSource()?.origins ?? [];
	const isAllowed = isLocalDevOrigin(origin) || origins.includes(origin);
	if (!isAllowed) {
		logger.warn("themeManager", `Unauthorized origin attempted theme operation: ${origin}`);
	}
	return isAllowed;
}

/** Fetches a store item and stores it as a save. Null when there is no store or the item is gone. */
export async function installStoreItem(id: string): Promise<{ save: Save; removedScriptFields: number } | null> {
	const source = getThemeSource();
	const item = await source?.fetchItem(id);
	if (!item) {
		logger.error("themeManager", `Failed to fetch store item for install: ${id}`);
		return null;
	}
	const result = await installStoreSave(item);
	void source?.reportDownload?.(id);
	logger.info("themeManager", `Store item installed: ${result.save.name}`);
	return result;
}

export async function isStoreItemInstalled(id: string): Promise<boolean> {
	try {
		return (await findStoreSave(id)) !== undefined;
	} catch (error) {
		logger.warn("themeManager", `Failed to check store item installation: ${id}`, error);
		return false;
	}
}

/** Updates the active save from its store item and loads it again. */
export async function checkAndUpdateTheme(manual: boolean = false): Promise<void> {
	const autoUpdate = await getRootValue("AutoUpdateTheme");
	if (!manual && !autoUpdate) return;

	const activeId = await getActiveSaveId();
	const active = activeId ? findSave(await listAllSaves(), activeId) : undefined;
	if (!active?.storeId) {
		if (manual) logger.info("themeManager", "No store save active for update check");
		return;
	}

	const item = await getThemeSource()?.fetchItem(active.storeId);
	if (!item) {
		if (manual) logger.warn("themeManager", "Could not reach update server");
		return;
	}
	await installStoreSave(item);
	await loadSave(active.id);
	logger.info("themeManager", `Save updated from store: ${active.name}`);
}
