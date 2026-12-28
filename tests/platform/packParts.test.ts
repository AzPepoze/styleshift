// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { createPackParts } from "#platform/packs/background";
import { MANAGER_COMMANDS } from "#platform/packs/managerCommands";
import { installedPack, memoryStore } from "./packFixtures";

const EXTENSION_ORIGIN = "chrome-extension://engine/";
const SITE_SENDER = { id: "engine", url: "https://site.example/page" };
const EXTENSION_SENDER = { id: "engine", url: EXTENSION_ORIGIN + "setting/styleshift.html" };
const NOT_ALLOWED = "Only the extension's own pages can manage packs.";

let calls;
let permissionListeners;
let messageListeners;

function fakeUserScripts() {
	const registered = new Map();
	return {
		getScripts: async () => [...registered.keys()].map((id) => ({ id })),
		register: async (scripts) => {
			for (const script of scripts) {
				calls.push(`register:${script.id}`);
				registered.set(script.id, script);
			}
		},
		unregister: async ({ ids }) => {
			for (const id of ids) registered.delete(id);
		},
	};
}

function fakeChrome() {
	return {
		runtime: {
			id: "engine",
			getURL: (path) => EXTENSION_ORIGIN + path,
			onConnect: { addListener: () => {} },
			onInstalled: { addListener: () => {} },
			onStartup: { addListener: () => {} },
			userScripts: undefined,
		},
		permissions: {
			onAdded: { addListener: (listener) => void permissionListeners.push(listener) },
		},
		storage: { onChanged: { addListener: () => {} } },
		userScripts: fakeUserScripts(),
	};
}

beforeEach(() => {
	calls = [];
	permissionListeners = [];
	messageListeners = 0;
	globalThis.fetch = async () => ({ text: async () => "runtime" });
	globalThis.chrome = fakeChrome();
});

afterEach(() => {
	delete globalThis.chrome;
});

test("a content script sender is refused for every manager command", () => {
	const parts = createPackParts(memoryStore([installedPack("a", "tok-a")]));
	for (const command of MANAGER_COMMANDS) {
		const replies = [];
		const handled = parts.answerManagerMessage({ Command: command, data: {} }, SITE_SENDER, (reply) =>
			replies.push(reply),
		);
		expect(handled).toBe(true);
		expect(replies).toEqual([{ ok: false, error: NOT_ALLOWED }]);
	}
});

test("an extension page sender gets the manager command's answer", async () => {
	const parts = createPackParts(memoryStore([installedPack("a", "tok-a")]));
	const replies = [];
	parts.answerManagerMessage({ Command: "listPacks", data: {} }, EXTENSION_SENDER, (reply) => replies.push(reply));
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(replies).toHaveLength(1);
	expect(replies[0].ok).toBe(true);
	expect(JSON.stringify(replies)).not.toContain("tok-a");
});

test("the pack listeners attach once, and registering runs when userScripts is granted", async () => {
	const parts = createPackParts(memoryStore([installedPack("a", "tok-a")]));
	parts.listen(async () => true);
	expect(permissionListeners).toHaveLength(1);
	chrome.runtime.onUserScriptMessage = { addListener: () => void (messageListeners += 1) };
	permissionListeners[0]({ permissions: ["userScripts"] });
	permissionListeners[0]({ permissions: ["userScripts"] });
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(messageListeners).toBe(1);
	expect(calls).toEqual(["register:a", "register:a"]);
});

test("other permissions do not attach the pack listeners", async () => {
	const parts = createPackParts(memoryStore([installedPack("a", "tok-a")]));
	parts.listen(async () => true);
	chrome.runtime.onUserScriptMessage = { addListener: () => void (messageListeners += 1) };
	permissionListeners[0]({ permissions: ["tabs"] });
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(messageListeners).toBe(0);
	expect(calls).toEqual([]);
});
