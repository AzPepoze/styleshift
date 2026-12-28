import { expect, mock, spyOn, test } from "bun:test";
import { logger } from "#shared/logger";
import { migrateStorageIfNeeded } from "#runtime/storage/migrateStorage";
import { STORAGE_VERSION } from "#runtime/storage/storageKeys";

const onFailure = mock(() => {});

test("the migration runs once, sets storageVersion and persists", async () => {
	const migrate = mock((data) => ({ ...data, renamed: true }));
	const persist = mock(async () => {});
	const first = await migrateStorageIfNeeded({ old: 1 }, migrate, persist, onFailure);
	expect(first).toEqual({ old: 1, renamed: true, storageVersion: STORAGE_VERSION });
	expect(migrate).toHaveBeenCalledTimes(1);
	expect(persist).toHaveBeenCalledTimes(1);

	const second = await migrateStorageIfNeeded(first, migrate, persist, onFailure);
	expect(second).toBe(first);
	expect(migrate).toHaveBeenCalledTimes(1);
	expect(persist).toHaveBeenCalledTimes(1);
});

test("the migration does not run when storageVersion is already current", async () => {
	const migrate = mock((data) => data);
	const persist = mock(async () => {});
	const data = { storageVersion: STORAGE_VERSION, kept: true };
	expect(await migrateStorageIfNeeded(data, migrate, persist, onFailure)).toBe(data);
	expect(migrate).not.toHaveBeenCalled();
	expect(persist).not.toHaveBeenCalled();
});

test("a throwing migration leaves the stored data unchanged and logs the error", async () => {
	const errorSpy = spyOn(logger, "error").mockImplementation(() => {});
	const migrate = () => {
		throw new Error("bad data");
	};
	const persist = mock(async () => {});
	const data = { old: 1 };
	expect(await migrateStorageIfNeeded(data, migrate, persist, onFailure)).toBe(data);
	expect(data).toEqual({ old: 1 });
	expect(persist).not.toHaveBeenCalled();
	expect(errorSpy).toHaveBeenCalledTimes(1);
	expect(onFailure).toHaveBeenCalledTimes(1);
	errorSpy.mockRestore();
});

test("without a project migration only the version is set", async () => {
	const persist = mock(async () => {});
	expect(await migrateStorageIfNeeded({ a: 1 }, undefined, persist, onFailure)).toEqual({
		a: 1,
		storageVersion: STORAGE_VERSION,
	});
	expect(persist).toHaveBeenCalledTimes(1);
});
