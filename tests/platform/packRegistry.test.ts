// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { logger } from "#shared/logger";
import { registerAllPacks, registerPack, unregisterPack } from "#platform/packs/registry";
import { installedPack, memoryStore } from "./packFixtures";

const RUNTIME_TEXT = "var runtimeMarker = 1;";

let calls;
let logged;
let originalError;
let originalFetch;

/** A userScripts API that refuses to register one id, and records every call in order. */
function fakeUserScripts(failingId) {
	const registered = new Map();
	return {
		getScripts: async () => [...registered.keys()].map((id) => ({ id })),
		register: async (scripts) => {
			for (const script of scripts) {
				calls.push(`register:${script.id}`);
				if (script.id === failingId) throw new Error(`register refused for ${script.id}`);
				registered.set(script.id, script);
			}
		},
		unregister: async ({ ids }) => {
			for (const id of ids) {
				calls.push(`unregister:${id}`);
				registered.delete(id);
			}
		},
	};
}

beforeEach(() => {
	calls = [];
	logged = [];
	originalError = logger.error;
	originalFetch = globalThis.fetch;
	logger.error = (...args) => void logged.push(args);
	globalThis.fetch = async () => ({ text: async () => RUNTIME_TEXT });
});

afterEach(() => {
	logger.error = originalError;
	globalThis.fetch = originalFetch;
	delete globalThis.chrome;
});

function useUserScripts(failingId) {
	globalThis.chrome = {
		runtime: { getURL: (path) => `chrome-extension://engine/${path}` },
		userScripts: fakeUserScripts(failingId),
	};
}

test("one bad pack does not stop the others, and the log names the pack without its token or script", async () => {
	useUserScripts("b");
	const store = memoryStore([installedPack("a", "tok-a"), installedPack("b", "tok-b"), installedPack("c", "tok-c")]);
	await registerAllPacks(store);
	expect(calls.filter((call) => call.startsWith("register:"))).toEqual(["register:a", "register:b", "register:c"]);
	expect(logged).toHaveLength(1);
	expect(JSON.stringify(logged)).toContain('Could not register the pack \\"b\\"');
	expect(JSON.stringify(logged)).toContain("register refused for b");
	expect(JSON.stringify(logged)).not.toContain("tok-b");
	expect(JSON.stringify(logged)).not.toContain("runtimeMarker");
});

test("steps run in order, and a failed step does not stop the next", async () => {
	useUserScripts("bad");
	await registerPack(installedPack("good", "tok-good"));
	calls = [];
	const results = await Promise.allSettled([
		registerPack(installedPack("bad", "tok-bad")),
		unregisterPack("good"),
		registerPack(installedPack("good", "tok-good")),
	]);
	expect(results.map((result) => result.status)).toEqual(["rejected", "fulfilled", "fulfilled"]);
	expect(calls).toEqual(["register:bad", "unregister:good", "register:good"]);
	expect(results[0].reason.message).toBe("register refused for bad");
});
