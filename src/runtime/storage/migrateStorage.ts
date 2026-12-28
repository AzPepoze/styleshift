import { logger } from "#shared/logger";
import { STORAGE_VERSION } from "./storageKeys";

export type StorageData = Record<string, unknown>;
export type MigrateStorage = (stored: StorageData) => StorageData;

/**
 * Runs the project's migration once, for storage that is not at STORAGE_VERSION yet.
 * A throwing migration leaves the stored data as it was and calls onFailure.
 */
export async function migrateStorageIfNeeded(
	data: StorageData,
	migrate: MigrateStorage | undefined,
	persist: (next: StorageData) => Promise<void>,
	onFailure: () => void,
): Promise<StorageData> {
	if (data.storageVersion === STORAGE_VERSION) return data;
	let migrated: StorageData;
	try {
		migrated = migrate ? migrate({ ...data }) : { ...data };
	} catch (error) {
		logger.error("STORAGE", "Storage migration failed; stored data was not changed", error);
		onFailure();
		return data;
	}
	const next = { ...migrated, storageVersion: STORAGE_VERSION };
	await persist(next);
	return next;
}
