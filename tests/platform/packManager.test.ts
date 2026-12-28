// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { runManagerCommand } from "#platform/packs/managerCommands";
import { installedPack, memoryStore, packData } from "./packFixtures";

const EXTENSION_ORIGIN = "chrome-extension://engine/";

let stored;

beforeEach(() => {
	stored = {};
	globalThis.chrome = {
		runtime: { id: "engine", getURL: (path) => EXTENSION_ORIGIN + path },
		storage: {
			local: {
				get: async (key) => ({ [key]: stored[key] }),
				set: async (items) => Object.assign(stored, items),
				remove: async (key) => void delete stored[key],
			},
		},
	};
});

afterEach(() => {
	delete globalThis.chrome;
});

test("a pack from another repo cannot take an installed id, and the old pack and data stay", async () => {
	const store = memoryStore([installedPack("notes", "tok-old", { repo: "owner/one", repoId: 7 })]);
	stored["pack:notes"] = { kept: true };
	const install = runManagerCommand(store, "installPack", { pack: packData("notes"), repo: "owner/two", repoId: 9 });
	await expect(install).rejects.toThrow('Another pack already uses the id "notes".');
	expect((await store.get("notes")).token).toBe("tok-old");
	expect(stored["pack:notes"]).toEqual({ kept: true });
});

test("a reinstall from the same repo is allowed and keeps the pack's data", async () => {
	const store = memoryStore([installedPack("notes", "tok-old", { repo: "owner/one", repoId: 7 })]);
	stored["pack:notes"] = { kept: true };
	await runManagerCommand(store, "installPack", { pack: packData("notes"), repo: "owner/one", repoId: 7 });
	expect((await store.get("notes")).token).not.toBe("tok-old");
	expect(stored["pack:notes"]).toEqual({ kept: true });
});

test("without a repoId, the same repo text is the same repo", async () => {
	const store = memoryStore([installedPack("notes", "tok-old")]);
	await runManagerCommand(store, "installPack", { pack: packData("notes"), repo: "local" });
	expect((await store.get("notes")).token).not.toBe("tok-old");
	await expect(runManagerCommand(store, "installPack", { pack: packData("notes"), repo: "owner/two" })).rejects.toThrow(
		'Another pack already uses the id "notes".',
	);
});

test("a pack cannot use the id of the project that hosts the packs", async () => {
	const store = memoryStore([]);
	await expect(runManagerCommand(store, "installPack", { pack: packData("test-project") })).rejects.toThrow(
		'The id "test-project" belongs to StyleShift itself.',
	);
	expect(await store.list()).toEqual([]);
});

test("origin fields are type-checked", async () => {
	const store = memoryStore([]);
	await expect(runManagerCommand(store, "installPack", { pack: packData("notes"), repoId: "7" })).rejects.toThrow(
		"repoId must be an integer",
	);
});
