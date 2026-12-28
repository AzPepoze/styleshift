import { sleep } from "../helpers/utilities";
import { createError } from "../helpers/notifications";
import { applySettingMoves } from "../settings/migrations";
import { logger } from "#shared/logger";
import { getStorageKey } from "../helpers/context";
import { migrateStorageIfNeeded } from "./migrateStorage";
import { getPlatform } from "../../platform/platform";
import { getProject } from "../project";
import { EXTERNAL_STORAGE_KEYS } from "./storageKeys";

export { EXTERNAL_STORAGE_KEYS };

export let cachedStorageData: any = {};
let isStorageInitialized = false;
let isPersistenceSuppressed = false;
let hasMigrationFailed = false;

export function suppressStoragePersistence(suppress: boolean) {
	isPersistenceSuppressed = suppress;
	if (suppress) {
		logger.info("STORAGE", "Persistence suppressed (Preview Mode)");
	} else {
		logger.info("STORAGE", "Persistence restored");
	}
}

export async function initializeStorageConnection(): Promise<void> {
	const storageKey = getStorageKey();
	logger.info("STORAGE", "Attempting to load data for key:", storageKey);

	const domainData = await getPlatform().storage.get(storageKey);

	if (domainData && typeof domainData === "object") {
		cachedStorageData = domainData;
		logger.info("STORAGE", "Data successfully loaded:", storageKey);
	} else {
		cachedStorageData = {};
	}
	isStorageInitialized = true;
	await migrateStorageOnce();
	await migrateStoredSettings();
}

/** Runs the project's migrateStorage once, before the first read, until the storage has the current version. */
async function migrateStorageOnce(): Promise<void> {
	const persist = async (next: Record<string, unknown>) => {
		cachedStorageData = next;
		await persistCachedDataToStorage();
	};
	cachedStorageData = await migrateStorageIfNeeded(
		cachedStorageData,
		getProject().migrateStorage,
		persist,
		stopWritingAfterFailedMigration,
	);
}

/** Storage cleanup removes keys it does not know, which would delete the data that could not be migrated. */
function stopWritingAfterFailedMigration(): void {
	hasMigrationFailed = true;
	createError("Your saved settings could not be updated. They are kept as they were, and changes are not saved.");
}

async function migrateStoredSettings(): Promise<void> {
	const stored = cachedStorageData["currentSettings"];
	if (!stored || typeof stored !== "object") return;
	const migrated = applySettingMoves(stored, getProject().migrations);
	if (JSON.stringify(migrated) === JSON.stringify(stored)) return;
	cachedStorageData["currentSettings"] = migrated;
	await persistCachedDataToStorage();
}

async function ensureInitialized(): Promise<void> {
	while (!isStorageInitialized) {
		await sleep(50);
	}
}

export async function saveRootValue(key: string, value: any, delayPersistence = false): Promise<boolean> {
	await ensureInitialized();
	cachedStorageData[key] = value;
	logger.info("STORAGE", "Updating root key:", key, value);

	if (!delayPersistence) {
		return await persistCachedDataToStorage();
	}
	return true;
}

export async function saveUserSetting(settingId: string, value: any, delayPersistence = false): Promise<boolean> {
	await ensureInitialized();
	if (cachedStorageData["currentSettings"] == null) {
		cachedStorageData["currentSettings"] = {};
	}
	cachedStorageData["currentSettings"][settingId] = value;
	if (cachedStorageData["activeSaveId"]) cachedStorageData["activeSaveChanged"] = true;
	logger.info("STORAGE", "Updating user setting:", settingId, value);

	if (!delayPersistence) {
		return await persistCachedDataToStorage();
	}
	return true;
}

export async function saveToStorage(key: string, value: any, delayPersistence = false): Promise<boolean> {
	if (EXTERNAL_STORAGE_KEYS.includes(key)) {
		return await saveRootValue(key, value, delayPersistence);
	} else {
		return await saveUserSetting(key, value, delayPersistence);
	}
}

export async function persistCachedDataToStorage(): Promise<boolean> {
	const canPersist = isStorageInitialized && !isPersistenceSuppressed && !hasMigrationFailed;
	if (!canPersist) return false;
	logger.info("STORAGE", "Persisting data to disk:", getStorageKey());
	try {
		await getPlatform().storage.set(getStorageKey(), cachedStorageData);
		return true;
	} catch (error) {
		logger.error("STORAGE", "Failed to save data:", error);
		createError("Could not save your changes. Check the console for details.");
		return false;
	}
}

export async function getRootValue(key?: string): Promise<any> {
	await ensureInitialized();
	return key == null ? cachedStorageData : cachedStorageData[key];
}

export async function getUserSetting(settingId: string): Promise<any> {
	await ensureInitialized();
	return cachedStorageData["currentSettings"]?.[settingId] ?? null;
}

export async function getFromStorage(key: string): Promise<any> {
	const settingValue = await getUserSetting(key);
	return settingValue !== null ? settingValue : await getRootValue(key);
}

/** Removes this project's data only: the storage also holds other projects' data and every pack's data. */
export async function wipeAllExtensionStorage(): Promise<void> {
	await getPlatform().storage.remove(getStorageKey());
}
