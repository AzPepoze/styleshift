import { createNotification } from "../helpers/notifications";
import { persistCachedDataToStorage, saveToStorage } from "../storage/manager";
import { getAddOnItems } from "../settings/registry/items";
import { getPlatform } from "../../platform/platform";
import { logger } from "#shared/logger";
import { refreshExtensionState } from "../lifecycle";
import { projectName } from "../names";
import type { SettingValue } from "../settings/types/styleshiftTypes";
import { runSettingCode } from "./userCode";

// ============================
// Config
// ============================

const METADATA_PATH = "types/metadata.json";

// ============================
// State
// ============================

export let isDevModulesLoaded = false;
export let hasAttemptedDevModuleLoad = false;
export let jszipInstance: any;
export let codemirrorInstance: any;

export const globalMetadataCache: any[] = [];

// ============================
// Helpers
// ============================

// ============================
// Main logic
// ============================

export async function saveAndRefreshAll(): Promise<void> {
	logger.info("STORAGE", "Saving structure and refreshing all...");
	await saveItems();
	await refreshExtensionState();
}

export async function saveItems(): Promise<void> {
	await saveToStorage("addOnItems", getAddOnItems(), true);
	await persistCachedDataToStorage();
}

export function executeSettingScript(settingObject: any, functionProperty: string, value?: SettingValue): void {
	void runSettingCode(settingObject[functionProperty], settingObject.id, value);
}

export async function loadMetadata(): Promise<void> {
	if (globalMetadataCache.length > 0) return;
	const metadataUrl = getPlatform().assetUrl(METADATA_PATH);
	logger.debug("runtime", "Fetching metadata from:", metadataUrl);
	const response = await fetch(metadataUrl);
	const data = await response.json();
	globalMetadataCache.length = 0;
	globalMetadataCache.push(...data);
}

export async function loadJSZip(): Promise<void> {
	if (jszipInstance) return;
	jszipInstance = await getPlatform().importModule("jszip");
}

export async function loadCodeMirror(): Promise<void> {
	if (codemirrorInstance) return;
	codemirrorInstance = await getPlatform().importModule("codemirror");
}

export async function initializeDeveloperEnvironment(): Promise<void> {
	if (hasAttemptedDevModuleLoad || isDevModulesLoaded) return;

	hasAttemptedDevModuleLoad = true;

	const loaderUi = await createNotification({
		icon: "sync",
		title: `${projectName} - Loading Developer Modules`,
		content: "Preparing environment...",
		timeout: -1,
	});

	try {
		logger.info("runtime", "Loading developer environment...");

		loaderUi.setContent("Fetching Metadata...");
		await loadMetadata();

		loaderUi.setContent("Loading JSZip...");
		await loadJSZip();

		loaderUi.setContent("Loading CodeMirror...");
		await loadCodeMirror();

		logger.info("runtime", "Developer environment loaded successfully.");
		loaderUi.setIcon("check_circle");
		loaderUi.setTitle("Developer Environment Ready");
		loaderUi.setContent("");

		setTimeout(() => loaderUi.close(), 2000);
		isDevModulesLoaded = true;
	} catch (error) {
		const errorName = (error as any)?.name;
		const isAbort = errorName === "AbortError" || errorName === "NS_ERROR_ABORT";

		logger.error("runtime", "Failed to load developer modules:", error);

		loaderUi.setIcon("warning");
		if (isAbort) {
			loaderUi.setTitle("Load Aborted");
			loaderUi.setContent(
				"The operation was aborted by the browser. (This often happens if the page is navigated or reloaded during loading)",
			);
		} else {
			loaderUi.setTitle("Developer Module Error");
			const message = error instanceof Error ? error.message : String(error);
			loaderUi.setContent(`${message}\n(Check console for details)`);
		}

		setTimeout(() => loaderUi.close(), 10000);
		hasAttemptedDevModuleLoad = false;
	}
}
