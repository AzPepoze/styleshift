// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { logger } from "#shared/logger";
import { createPackBroker } from "#platform/packs/broker";
import { isExtensionPageSender, runManagerCommand } from "#platform/packs/managerCommands";
import { installedPack as pack, memoryStore } from "./packFixtures";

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

const noBackground = async () => true;

test("a made-up token is refused and the reply does not echo it", async () => {
	const broker = createPackBroker(memoryStore([pack("a", "tok-a")]));
	const reply = await broker.handleRequest(
		{ token: "made-up", command: "storageGet", data: { key: "pack:a", field: "x" } },
		noBackground,
	);
	expect(reply).toEqual({ ok: false, error: "unknown token" });
	expect(JSON.stringify(reply)).not.toContain("made-up");
});

test("an unknown command is refused", async () => {
	const broker = createPackBroker(memoryStore([pack("a", "tok-a")]));
	const reply = await broker.handleRequest({ token: "tok-a", command: "installPack" }, noBackground);
	expect(reply).toEqual({ ok: false, error: "unknown command" });
});

test("a pack's storage goes only under its own key, and a key of another pack is refused", async () => {
	const broker = createPackBroker(memoryStore([pack("a", "tok-a"), pack("b", "tok-b")]));
	await broker.handleRequest(
		{ token: "tok-a", command: "storageSet", data: { key: "pack:a", field: "on", value: true } },
		noBackground,
	);
	expect(Object.keys(stored)).toEqual(["pack:a"]);

	const read = await broker.handleRequest(
		{ token: "tok-b", command: "storageGet", data: { key: "pack:a", field: "on" } },
		noBackground,
	);
	expect(read).toEqual({ ok: false, error: "key is not the pack's own" });
	const own = await broker.handleRequest(
		{ token: "tok-a", command: "storageGet", data: { key: "pack:a", field: "on" } },
		noBackground,
	);
	expect(own).toEqual({ ok: true, result: true });
});

test("storage clear removes only the pack's own key", async () => {
	stored["pack:b"] = { on: true };
	const broker = createPackBroker(memoryStore([pack("a", "tok-a"), pack("b", "tok-b")]));
	await broker.handleRequest(
		{ token: "tok-a", command: "storageSet", data: { key: "pack:a", field: "x", value: 1 } },
		noBackground,
	);
	await broker.handleRequest({ token: "tok-a", command: "storageClear", data: { key: "pack:a" } }, noBackground);
	expect(Object.keys(stored)).toEqual(["pack:b"]);
});

test("settings commands go to the background handler", async () => {
	const broker = createPackBroker(memoryStore([pack("a", "tok-a")]));
	const reply = await broker.handleRequest(
		{ token: "tok-a", command: "openSettingPage" },
		async (command) => `ran ${command}`,
	);
	expect(reply).toEqual({ ok: true, result: "ran openSettingPage" });
});

test("only extension pages count as manager senders", () => {
	expect(isExtensionPageSender({ id: "engine", url: EXTENSION_ORIGIN + "setting/styleshift.html" })).toBe(true);
	expect(isExtensionPageSender({ id: "engine", url: "https://site.example/page" })).toBe(false);
	expect(isExtensionPageSender({ id: "other", url: EXTENSION_ORIGIN + "x.html" })).toBe(false);
});

test("list packs never returns tokens", async () => {
	const store = memoryStore([pack("a", "tok-a")]);
	const list = await runManagerCommand(createPackBroker(store), "listPacks", {});
	expect(list.length).toBe(1);
	expect(JSON.stringify(list)).not.toContain("tok-a");
});

test("a removed pack's token is refused at once", async () => {
	const broker = createPackBroker(memoryStore([pack("a", "tok-a")]));
	const read = { token: "tok-a", command: "storageGet", data: { key: "pack:a", field: "x" } };
	expect(await broker.handleRequest(read, noBackground)).toEqual({ ok: true, result: undefined });
	await broker.store.remove("a");
	expect(await broker.handleRequest(read, noBackground)).toEqual({ ok: false, error: "unknown token" });
});

test("a disabled pack's token is refused at once", async () => {
	const broker = createPackBroker(memoryStore([pack("a", "tok-a")]));
	await broker.handleRequest({ token: "tok-a", command: "boot" }, noBackground);
	await broker.store.put(pack("a", "tok-a", { enabled: false }));
	const reply = await broker.handleRequest({ token: "tok-a", command: "boot" }, noBackground);
	expect(reply).toEqual({ ok: false, error: "unknown token" });
});

test("token lookups reuse the index instead of listing every pack each time", async () => {
	const source = memoryStore([pack("a", "tok-a")]);
	let listCalls = 0;
	const counted = { ...source, list: async () => ((listCalls += 1), source.list()) };
	const broker = createPackBroker(counted);
	await broker.handleRequest({ token: "tok-a", command: "boot" }, noBackground);
	await broker.handleRequest({ token: "tok-a", command: "boot" }, noBackground);
	expect(listCalls).toBe(1);
});

test("a refused request logs without the pack's token", async () => {
	const originalError = logger.error;
	const logged = [];
	logger.error = (...args) => void logged.push(args);
	try {
		const broker = createPackBroker(memoryStore([pack("a", "tok-a")]));
		await broker.handleRequest(
			{ token: "tok-a", command: "storageSet", data: { key: "pack:b", field: "x", value: 1 } },
			noBackground,
		);
	} finally {
		logger.error = originalError;
	}
	expect(logged.length).toBeGreaterThan(0);
	expect(JSON.stringify(logged)).not.toContain("tok-a");
});
