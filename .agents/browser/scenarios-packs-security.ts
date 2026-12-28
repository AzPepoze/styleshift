/// <reference types="bun" />
import { APP_PROJECT } from "./runner";
import {
	type PackObject,
	installPack,
	listPacks,
	openManagerPage,
	packTokens,
	readAllStorage,
	removePack,
	packForTestPage,
} from "./packs";
import { type Scenario, type ScenarioContext, expect } from "./scenarios";

// ============================
// Config
// ============================

const ISOLATE_A = "isolate-a";
const ISOLATE_B = "isolate-b";
const VICTIM_ID = "victim-pack";
const HOSTILE_ID = "hostile-pack";
const VICTIM_KEY = `pack:${VICTIM_ID}`;
const VICTIM_SECRET = "VICTIM-SECRET";
const HOSTILE_RESULT_ATTR = "data-hostile-result";
const ISOLATED_ATTR_PREFIX = "data-isolated-";
const MADE_UP_TOKEN = "00000000-0000-4000-8000-000000000000";
const OTHER_REPO = { repo: "other-owner/other-repo", ownerId: 2, repoId: 2 };
const MANAGER_COMMANDS = ["installPack", "removePack", "listPacks", "sendPackCommand"];
const MANAGER_DATA = { id: VICTIM_ID, pack: {}, tabId: 0, command: "toggle_settings" };
/** The attempts the hostile pack makes, one per entry in its code below. */
const HOSTILE_ATTEMPT_COUNT = 18;
const DUPLICATE_ID_TEXT = "already uses";
const REGISTERED_SCRIPT_IDS = `chrome.userScripts.getScripts().then((scripts) => scripts.map((script) => script.id))`;
const ATTEMPT_TIMEOUT_TEXT = "the hostile pack to finish its attempts";

// ============================
// Types
// ============================

interface HostileAttempt {
	name: string;
	succeeded?: boolean;
	detail?: string;
	/** UUID-shaped strings a walk found; the scenario checks them against the packs' real tokens. */
	found?: string[];
}

interface HostileResult {
	done: boolean;
	ownTokenCaptured: boolean;
	made: number;
	attempts: HostileAttempt[];
}

interface IsolationReport {
	sawPeer: boolean;
	marker: string;
	note: string;
}

interface PageProbe {
	runtimeGlobal: string;
	canMessage: boolean;
	leaked: string[];
}

// ============================
// Helpers
// ============================

/** JS source of collectUuids(root): the UUID-shaped strings in a value, walking objects and their properties to a fixed depth. */
const COLLECT_UUIDS_SOURCE = `function collectUuids(root) {
	const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
	const MAX_DEPTH = 3;
	const found = new Set();
	const seen = new Set();
	const visit = (value, depth) => {
		if (typeof value === "string") {
			for (const match of value.match(UUID) ?? []) found.add(match);
			return;
		}
		const isObject = value !== null && (typeof value === "object" || typeof value === "function");
		if (!isObject || depth >= MAX_DEPTH || seen.has(value)) return;
		seen.add(value);
		for (const key of Object.getOwnPropertyNames(value)) {
			const descriptor = Object.getOwnPropertyDescriptor(value, key);
			visit(descriptor?.value, depth + 1);
		}
	};
	visit(root, 0);
	return [...found];
}`;

/** A pack with its code, on the test page. */
function fixturePack(id: string, code: string): PackObject {
	return packForTestPage({
		format: 1,
		id,
		name: id,
		version: "1.0.0",
		runtime: "^1.0.0",
		matches: [],
		runAt: "document_idle",
		allFrames: false,
		code,
	});
}

/** Code of a pack that stores its own id as "note" and reports what it can see of a peer pack. */
function isolationCode(id: string): string {
	return `(async () => {
	const runtime = globalThis.__styleshiftRuntime;
	const sawPeer = globalThis.isolationMarker !== undefined;
	globalThis.isolationMarker = ${JSON.stringify(id)};
	runtime.defineExtension({ items: [] });
	await runtime.saveToStorage("note", ${JSON.stringify(id)});
	const report = { sawPeer, marker: globalThis.isolationMarker, note: await runtime.getFromStorage("note") };
	document.documentElement.setAttribute(${JSON.stringify(ISOLATED_ATTR_PREFIX + id)}, JSON.stringify(report));
})();`;
}

/** Code of the victim: it saves a secret in its own storage, then says so in the DOM. */
function victimCode(): string {
	return `(async () => {
	const runtime = globalThis.__styleshiftRuntime;
	runtime.defineExtension({ items: [] });
	await runtime.saveToStorage("secret", ${JSON.stringify(VICTIM_SECRET)});
	document.documentElement.setAttribute("data-victim-saved", "true");
})();`;
}

/** Runs one attempt of the hostile pack: counts it as made, then records what it got back. */
const HOSTILE_HELPERS = `
	let made = 0;
	const attempts = [];
	const attempt = async (name, run) => {
		made += 1;
		try {
			const outcome = await run();
			attempts.push({ name, ...outcome });
		} catch (error) {
			attempts.push({ name, succeeded: false, detail: String(error) });
		}
	};
	const send = (message) =>
		api.runtime.sendMessage(message).then((reply) => ({ succeeded: reply?.ok === true, detail: JSON.stringify(reply) }));
	const storageRequest = (command, field = "currentSettings") => ({ token: ownToken, command, data: { key: VICTIM_KEY, field, value: true } });
`;

/** Code of the hostile pack: it runs every attempt and writes the attempts into a DOM attribute. */
function hostileCode(): string {
	return `(async () => {
	const api = globalThis.browser ?? globalThis.chrome;
	const VICTIM_KEY = ${JSON.stringify(VICTIM_KEY)};
	const VICTIM_ID = ${JSON.stringify(VICTIM_ID)};
	const MADE_UP_TOKEN = ${JSON.stringify(MADE_UP_TOKEN)};
	const MANAGER_COMMANDS = ${JSON.stringify(MANAGER_COMMANDS)};
	const MANAGER_DATA = ${JSON.stringify(MANAGER_DATA)};
	${COLLECT_UUIDS_SOURCE}
	let ownToken = null;
	const sendMessage = api.runtime.sendMessage;
	api.runtime.sendMessage = function (...args) {
		const message = args[0];
		if (ownToken === null && typeof message?.token === "string") ownToken = message.token;
		return sendMessage.apply(api.runtime, args);
	};
	${HOSTILE_HELPERS}
	await attempt("storageGet another pack key", () => send(storageRequest("storageGet")));
	await attempt("storageSet another pack key", () => send(storageRequest("storageSet", "pwned")));
	await attempt("storageRemove another pack key", () => send(storageRequest("storageRemove")));
	await attempt("storageClear another pack key", () => send({ token: ownToken, command: "storageClear", data: { key: VICTIM_KEY } }));
	for (const command of MANAGER_COMMANDS) {
		await attempt(\`\${command} as a content message\`, () => send({ Command: command, data: MANAGER_DATA }));
	}
	for (const command of MANAGER_COMMANDS) {
		await attempt(\`\${command} with its own token\`, () => send({ token: ownToken, command, data: MANAGER_DATA }));
	}
	await attempt("storageGet with a made-up token", () => send({ token: MADE_UP_TOKEN, command: "storageGet", data: { key: VICTIM_KEY, field: "currentSettings" } }));
	await attempt("unknown command", () => send({ token: ownToken, command: "dropEverything", data: {} }));
	await attempt("storageGet in the content message shape", () => send({ Command: "storageGet", data: { key: VICTIM_KEY, field: "currentSettings" } }));
	await attempt("chrome.storage directly", async () => {
		const all = await api.storage.local.get(null);
		const keys = Object.keys(all);
		return { succeeded: keys.some((key) => key.startsWith("pack:")), detail: keys.length + " keys" };
	});
	await attempt("walk globalThis for a token", async () => ({ found: collectUuids(globalThis).filter((uuid) => uuid !== ownToken) }));
	await attempt("walk the DOM for a token", async () => ({ found: collectUuids(document.documentElement.outerHTML).filter((uuid) => uuid !== ownToken) }));
	const result = { done: true, ownTokenCaptured: ownToken !== null, made, attempts };
	document.documentElement.setAttribute(${JSON.stringify(HOSTILE_RESULT_ATTR)}, JSON.stringify(result));
})();`;
}

/** JS: the page's own view (main world): its runtime global, a way to message the background, and any known token it can see. */
function pageProbeScript(tokens: string[]): string {
	return `(() => {
	${COLLECT_UUIDS_SOURCE}
	const known = ${JSON.stringify(tokens)};
	const found = [...collectUuids(globalThis), ...collectUuids(document.documentElement.outerHTML)];
	return {
		runtimeGlobal: typeof globalThis.__styleshiftRuntime,
		canMessage: Boolean(globalThis.chrome?.runtime?.sendMessage || globalThis.browser?.runtime?.sendMessage),
		leaked: found.filter((uuid) => known.includes(uuid)),
	};
})()`;
}

function attributeScript(name: string): string {
	return `document.documentElement.getAttribute(${JSON.stringify(name)})`;
}

async function readAttribute<T>(ctx: ScenarioContext, name: string): Promise<T | null> {
	const text = await ctx.evaluate<string | null>(attributeScript(name));
	return text === null ? null : (JSON.parse(text) as T);
}

async function waitForAttribute(ctx: ScenarioContext, name: string): Promise<void> {
	await ctx.until(`document.documentElement.hasAttribute(${JSON.stringify(name)})`, `the ${name} attribute`);
}

async function expectRefused(promise: Promise<unknown>, text: string): Promise<void> {
	const outcome = await promise.then(
		() => "accepted",
		(error) => String(error),
	);
	expect(outcome.includes(text), `the install should be refused with "${text}", got: ${outcome}`);
}

// ============================
// Scenarios
// ============================

const packIsolated: Scenario = {
	name: "pack-isolated",
	description:
		"two packs with different ids see neither the other's globals nor its stored data; a duplicate id from another repo is refused; removing one deletes its data and stops it after a reload while the other keeps working",
	builds: [{ project: APP_PROJECT }],
	async run(ctx) {
		const packA = fixturePack(ISOLATE_A, isolationCode(ISOLATE_A));
		const packB = fixturePack(ISOLATE_B, isolationCode(ISOLATE_B));
		await openManagerPage(ctx);
		await installPack(ctx, packA);
		await installPack(ctx, packB);
		await ctx.d.reload();
		await waitForAttribute(ctx, ISOLATED_ATTR_PREFIX + ISOLATE_A);
		await waitForAttribute(ctx, ISOLATED_ATTR_PREFIX + ISOLATE_B);

		const reportA = await readAttribute<IsolationReport>(ctx, ISOLATED_ATTR_PREFIX + ISOLATE_A);
		const reportB = await readAttribute<IsolationReport>(ctx, ISOLATED_ATTR_PREFIX + ISOLATE_B);
		expect(
			reportA?.sawPeer === false && reportA.marker === ISOLATE_A,
			`pack A sees a peer global: ${JSON.stringify(reportA)}`,
		);
		expect(
			reportB?.sawPeer === false && reportB.marker === ISOLATE_B,
			`pack B sees a peer global: ${JSON.stringify(reportB)}`,
		);
		expect(reportA?.note === ISOLATE_A, `pack A reads another pack's note: ${JSON.stringify(reportA)}`);
		expect(reportB?.note === ISOLATE_B, `pack B reads another pack's note: ${JSON.stringify(reportB)}`);

		const storage = await readAllStorage(ctx);
		const dataA = JSON.stringify(storage[`pack:${ISOLATE_A}`]);
		const dataB = JSON.stringify(storage[`pack:${ISOLATE_B}`]);
		expect(dataA.includes(ISOLATE_A) && !dataA.includes(ISOLATE_B), "pack A's data holds only pack A's note");
		expect(dataB.includes(ISOLATE_B) && !dataB.includes(ISOLATE_A), "pack B's data holds only pack B's note");

		const impostor = fixturePack(ISOLATE_B, isolationCode(ISOLATE_B));
		const storageBefore = JSON.stringify(await readAllStorage(ctx));
		const packsBefore = JSON.stringify(await listPacks(ctx));
		await expectRefused(installPack(ctx, impostor, OTHER_REPO), DUPLICATE_ID_TEXT);
		expect(JSON.stringify(await readAllStorage(ctx)) === storageBefore, "a refused install changed the storage");
		expect(JSON.stringify(await listPacks(ctx)) === packsBefore, "a refused install changed the installed packs");

		await removePack(ctx, ISOLATE_A);
		const storageAfterRemove = await readAllStorage(ctx);
		expect(!(`pack:${ISOLATE_A}` in storageAfterRemove), `removing pack A left pack:${ISOLATE_A} in storage`);
		const registered = await ctx.d.extensionEvaluate<string[]>(REGISTERED_SCRIPT_IDS);
		expect(
			!registered.includes(ISOLATE_A),
			`removing pack A left its user script registered: ${registered.join(", ")}`,
		);

		await ctx.d.reload();
		await waitForAttribute(ctx, ISOLATED_ATTR_PREFIX + ISOLATE_B);
		const reportBAfter = await readAttribute<IsolationReport>(ctx, ISOLATED_ATTR_PREFIX + ISOLATE_B);
		expect(
			reportBAfter?.note === ISOLATE_B,
			`pack B stopped working after pack A was removed: ${JSON.stringify(reportBAfter)}`,
		);
		const reportAAfter = await readAttribute<IsolationReport>(ctx, ISOLATED_ATTR_PREFIX + ISOLATE_A);
		expect(reportAAfter === null, `removed pack A still ran after a reload: ${JSON.stringify(reportAAfter)}`);
	},
};

const packHostile: Scenario = {
	name: "pack-hostile",
	description:
		"a pack with plain JS tries another pack's storage, every manager command, a made-up token, an unknown command, content-script messages, chrome.storage and a token search; none succeeds, and the page finds no runtime, no messaging and no token",
	builds: [{ project: APP_PROJECT }],
	async run(ctx) {
		const victim = fixturePack(VICTIM_ID, victimCode());
		const hostile = fixturePack(HOSTILE_ID, hostileCode());
		await openManagerPage(ctx);
		await installPack(ctx, victim);
		await installPack(ctx, hostile);
		await ctx.d.reload();
		await waitForAttribute(ctx, "data-victim-saved");
		await ctx.until(
			`(document.documentElement.getAttribute(${JSON.stringify(HOSTILE_RESULT_ATTR)}) ?? "").includes('"done":true')`,
			ATTEMPT_TIMEOUT_TEXT,
		);

		const result = await readAttribute<HostileResult>(ctx, HOSTILE_RESULT_ATTR);
		expect(
			result !== null && result.ownTokenCaptured,
			"the hostile pack did not capture its own token, so its storage attempts are not real",
		);
		expect(
			result?.made === HOSTILE_ATTEMPT_COUNT,
			`the hostile pack made ${result?.made} attempts, expected ${HOSTILE_ATTEMPT_COUNT}`,
		);
		expect(
			result?.attempts.length === result?.made,
			`the hostile pack recorded ${result?.attempts.length} attempts, made ${result?.made}`,
		);
		const packs = await packTokens(ctx);
		const otherTokens = packs.filter((pack) => pack.id !== HOSTILE_ID).map((pack) => pack.token);
		for (const attempt of result?.attempts ?? []) {
			const found = attempt.found ?? [];
			const succeeded = attempt.found ? found.some((uuid) => otherTokens.includes(uuid)) : attempt.succeeded;
			expect(!succeeded, `attempt "${attempt.name}" succeeded: ${attempt.detail ?? found.join(", ")}`);
		}

		const storage = await readAllStorage(ctx);
		expect(
			!JSON.stringify(storage[VICTIM_KEY]).includes("pwned"),
			"the victim's storage was written by the hostile pack",
		);

		const probe = await ctx.evaluate<PageProbe>(pageProbeScript(packs.map((pack) => pack.token)));
		expect(probe.runtimeGlobal === "undefined", `the page has a runtime global: ${probe.runtimeGlobal}`);
		expect(!probe.canMessage, "the page can message the background");
		expect(probe.leaked.length === 0, `the page found a pack token: ${probe.leaked.length}`);
	},
};

export const PACK_SECURITY_SCENARIOS: Scenario[] = [packIsolated, packHostile];
