// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { createUserScriptPlatform } from "#platform/userScript";

const config = {
	id: "notes",
	name: "Notes",
	version: "2.1.0",
	storageKey: "pack:notes",
	engineBase: "chrome-extension://engine/",
	assets: { "logo.png": "data:image/png;base64,AAAA" },
};

let sent = [];
let reply = null;

beforeEach(() => {
	sent = [];
	reply = { ok: true, result: "value" };
	globalThis.chrome = {
		runtime: {
			sendMessage: async (message) => {
				sent.push(message);
				return reply;
			},
		},
	};
});

afterEach(() => {
	delete globalThis.chrome;
});

test("storage requests carry the token and the pack's own key only", async () => {
	const platform = createUserScriptPlatform(config, "tok-1");
	const value = await platform.storage.get("enabled");
	expect(value).toBe("value");
	expect(sent[0]).toEqual({ token: "tok-1", command: "storageGet", data: { key: "pack:notes", field: "enabled" } });
});

test("a refused request rejects with the background's error", async () => {
	reply = { ok: false, error: "unknown token" };
	const platform = createUserScriptPlatform(config, "bad");
	await expect(platform.storage.set("x", 1)).rejects.toThrow("unknown token");
});

test("version and kind come from the pack", () => {
	const platform = createUserScriptPlatform(config, "tok-1");
	expect(platform.kind).toBe("userScript");
	expect(platform.version).toBe("2.1.0");
	expect(platform.isSettingsPage).toBe(false);
});

test("pack assets are data URIs and everything else is read from the engine", () => {
	const platform = createUserScriptPlatform(config, "tok-1");
	expect(platform.assetUrl("logo.png")).toBe("data:image/png;base64,AAAA");
	expect(platform.assetUrl("fonts/icons.woff2")).toBe("chrome-extension://engine/fonts/icons.woff2");
});

test("user code is unsupported and workers are not created", async () => {
	const platform = createUserScriptPlatform(config, "tok-1");
	expect((await platform.runUserCode({ code: "1", settingId: "a" })).reason).toBe("unsupported");
	expect(await platform.createWorker("x")).toBeNull();
});

test("a removed pack stops reconnecting and says it is not active", () => {
	const originalSetTimeout = globalThis.setTimeout;
	const reconnects = [];
	const listeners = {};
	globalThis.setTimeout = (callback) => reconnects.push(callback);
	globalThis.chrome.runtime.connect = () => ({
		onMessage: { addListener: (listener) => (listeners.message = listener) },
		onDisconnect: { addListener: (listener) => (listeners.disconnect = listener) },
		postMessage() {},
	});
	try {
		const platform = createUserScriptPlatform(config, "tok-1");
		platform.onCommand(() => {});
		listeners.disconnect();
		expect(reconnects.length).toBe(1);
		expect(platform.isActive()).toBe(true);
		listeners.message({ removed: true });
		listeners.disconnect();
		expect(reconnects.length).toBe(1);
		expect(platform.isActive()).toBe(false);
	} finally {
		globalThis.setTimeout = originalSetTimeout;
	}
});
