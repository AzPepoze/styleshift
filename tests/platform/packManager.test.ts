// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { createPackBroker } from "#platform/packs/broker";
import { runManagerCommand } from "#platform/packs/managerCommands";
import { PACK_PORT_NAME } from "#platform/packs/constants";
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
	const install = runManagerCommand(createPackBroker(store), "installPack", {
		pack: packData("notes"),
		repo: "owner/two",
		repoId: 9,
	});
	await expect(install).rejects.toThrow('Another pack already uses the id "notes".');
	expect((await store.get("notes")).token).toBe("tok-old");
	expect(stored["pack:notes"]).toEqual({ kept: true });
});

test("a reinstall from the same repo is allowed and keeps the pack's data", async () => {
	const store = memoryStore([installedPack("notes", "tok-old", { repo: "owner/one", repoId: 7 })]);
	stored["pack:notes"] = { kept: true };
	await runManagerCommand(createPackBroker(store), "installPack", {
		pack: packData("notes"),
		repo: "owner/one",
		repoId: 7,
	});
	expect((await store.get("notes")).token).not.toBe("tok-old");
	expect(stored["pack:notes"]).toEqual({ kept: true });
});

test("without a repoId, the same repo text is the same repo", async () => {
	const store = memoryStore([installedPack("notes", "tok-old")]);
	await runManagerCommand(createPackBroker(store), "installPack", { pack: packData("notes"), repo: "local" });
	expect((await store.get("notes")).token).not.toBe("tok-old");
	await expect(
		runManagerCommand(createPackBroker(store), "installPack", { pack: packData("notes"), repo: "owner/two" }),
	).rejects.toThrow('Another pack already uses the id "notes".');
});

test("a pack cannot use the id of the project that hosts the packs", async () => {
	const store = memoryStore([]);
	await expect(
		runManagerCommand(createPackBroker(store), "installPack", { pack: packData("test-project") }),
	).rejects.toThrow('The id "test-project" belongs to StyleShift itself.');
	expect(await store.list()).toEqual([]);
});

test("origin fields are type-checked", async () => {
	const store = memoryStore([]);
	await expect(
		runManagerCommand(createPackBroker(store), "installPack", { pack: packData("notes"), repoId: "7" }),
	).rejects.toThrow("repoId must be an integer");
});

function fakePort(tabId) {
	const port = {
		name: PACK_PORT_NAME,
		sender: { tab: { id: tabId } },
		posted: [],
		disconnected: false,
		onMessage: { addListener: (listener) => void (port.listener = listener) },
		onDisconnect: { addListener: () => {} },
		postMessage: (message) => void port.posted.push(message),
		disconnect: () => void (port.disconnected = true),
	};
	return port;
}

async function connectPack(broker, token, tabId) {
	const port = fakePort(tabId);
	broker.acceptPort(port);
	await port.listener({ token });
	return port;
}

test("sendPackCommand reaches one pack in one tab only", async () => {
	const broker = createPackBroker(memoryStore([installedPack("a", "tok-a"), installedPack("b", "tok-b")]));
	const packAInTab1 = await connectPack(broker, "tok-a", 1);
	const packAInTab2 = await connectPack(broker, "tok-a", 2);
	const packBInTab1 = await connectPack(broker, "tok-b", 1);
	await runManagerCommand(broker, "sendPackCommand", { id: "a", tabId: 1, command: "toggle_settings" });
	expect(packAInTab1.posted).toEqual([{ command: "toggle_settings" }]);
	expect(packAInTab2.posted).toEqual([]);
	expect(packBInTab1.posted).toEqual([]);
});

test("sendPackCommand refuses bad fields", async () => {
	const broker = createPackBroker(memoryStore([]));
	await expect(
		runManagerCommand(broker, "sendPackCommand", { id: "a", tabId: "1", command: "toggle_settings" }),
	).rejects.toThrow("tabId must be an integer");
	await expect(
		runManagerCommand(broker, "sendPackCommand", { id: "a", tabId: 1, command: "installPack" }),
	).rejects.toThrow("command must be an app command");
});

test("removePack deletes the pack's storage key and leaves other packs' data", async () => {
	const store = memoryStore([installedPack("notes", "tok-notes"), installedPack("other", "tok-other")]);
	stored["pack:notes"] = { kept: true };
	stored["pack:other"] = { kept: true };
	await runManagerCommand(createPackBroker(store), "removePack", { id: "notes" });
	expect(stored["pack:notes"]).toBeUndefined();
	expect(stored["pack:other"]).toEqual({ kept: true });
	expect(await store.get("notes")).toBeUndefined();
});

test("removePack disconnects the removed pack's ports and no other pack's", async () => {
	const broker = createPackBroker(memoryStore([installedPack("a", "tok-a"), installedPack("b", "tok-b")]));
	const portA = await connectPack(broker, "tok-a", 1);
	const portB = await connectPack(broker, "tok-b", 1);
	await runManagerCommand(broker, "removePack", { id: "a" });
	expect(portA.disconnected).toBe(true);
	expect(portB.disconnected).toBe(false);
	await expect(
		runManagerCommand(broker, "sendPackCommand", { id: "a", tabId: 1, command: "toggle_settings" }),
	).rejects.toThrow('The pack "a" is not running in this tab.');
	expect(portA.posted).toEqual([{ removed: true }]);
	expect(portB.posted).toEqual([]);
});

test("a port with an unknown token is told its pack is removed, so it stops reconnecting", async () => {
	const port = await connectPack(createPackBroker(memoryStore([])), "tok-gone", 1);
	expect(port.posted).toEqual([{ removed: true }]);
	expect(port.disconnected).toBe(true);
});

test("sendPackCommand says the pack is not running when no port of it is in the tab", async () => {
	const broker = createPackBroker(memoryStore([installedPack("a", "tok-a")]));
	await connectPack(broker, "tok-a", 2);
	await expect(
		runManagerCommand(broker, "sendPackCommand", { id: "a", tabId: 1, command: "toggle_settings" }),
	).rejects.toThrow('The pack "a" is not running in this tab.');
});

test("a pack installed again under a removed id starts with no data and no old port", async () => {
	const broker = createPackBroker(memoryStore([installedPack("a", "tok-old")]));
	const oldPort = await connectPack(broker, "tok-old", 1);
	stored["pack:a"] = { secret: "old" };
	await runManagerCommand(broker, "removePack", { id: "a" });
	await runManagerCommand(broker, "installPack", { pack: packData("a"), repo: "local" });
	expect(oldPort.disconnected).toBe(true);
	expect(stored["pack:a"]).toBeUndefined();
});
