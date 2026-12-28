// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { logger } from "#shared/logger";
import { startBackground } from "#platform/background";

const EXTENSION_SENDER = { id: "engine", url: "chrome-extension://engine/setting/styleshift.html" };
const SECRET_TOKEN = "tok-secret-value";

let listener;
let originalInfo;
let logged;

beforeEach(() => {
	listener = undefined;
	logged = [];
	originalInfo = logger.info;
	logger.info = (...args) => void logged.push(args);
	globalThis.chrome = {
		runtime: {
			getURL: (path) => `chrome-extension://engine/${path}`,
			onMessage: { addListener: (fn) => void (listener = fn) },
		},
		commands: { onCommand: { addListener: () => {} } },
		tabs: { create: () => {} },
	};
	startBackground();
});

afterEach(() => {
	logger.info = originalInfo;
	delete globalThis.chrome;
});

test("an incoming message is logged by its command name only", () => {
	listener(
		{ Command: "openSettingPage", token: SECRET_TOKEN, data: { pack: { code: "secret code" } } },
		EXTENSION_SENDER,
		() => {},
	);
	expect(logged).toEqual([["message", "Incoming message:", "openSettingPage"]]);
	expect(JSON.stringify(logged)).not.toContain(SECRET_TOKEN);
});

test("a project without packs answers no manager command", () => {
	const replies = [];
	const handled = listener({ Command: "listPacks", data: {} }, EXTENSION_SENDER, (reply) => replies.push(reply));
	expect(handled).toBe(false);
	expect(replies).toEqual([]);
});
