/// <reference types="bun" />
import path from "path";
import { REPO } from "./launch";
import {
	BUTTON,
	STEP_TIMEOUT_MS,
	type ScenarioContext,
	clickByTextScript,
	openSettings,
	scenarioContext,
} from "./scenarios";
import type { ExtensionInfo } from "./runner";

// ============================
// Config
// ============================

export const STARTER_PROJECT = path.join(REPO, "examples/starter");
export const STARTER_ID = "starter";
/** The options page of StyleShift: the extension page that sends manager commands. */
export const MANAGER_PAGE = "setting/styleshift.html";
const FULL_SETTINGS_BUTTON = "Full Settings Page";
/** Matches every port of 127.0.0.1, so the pack runs on the neutral test page whatever port it has. */
const TEST_PAGE_MATCH = "http://127.0.0.1/*";
const PACK_FILE = path.join("out", "pack", "styleshift.pack.json");
const CLI_MAIN = path.join(REPO, "cli/main.ts");
/** The background's answer while a pack has no port in the tab (the same words as src/platform/packs/managerCommands.ts). */
const NOT_RUNNING_TEXT = "is not running in this tab";
const RETRY_INTERVAL_MS = 50;

// ============================
// Types
// ============================

export interface PackObject {
	id: string;
	name: string;
	version: string;
	matches: string[];
	[field: string]: unknown;
}

interface ManagerReply {
	ok: boolean;
	result?: unknown;
	error?: string;
}

// ============================
// Helpers
// ============================

/** JS: the extension API of an extension page (Firefox names it browser, Chromium chrome). */
const EXTENSION_API = "(globalThis.browser ?? globalThis.chrome)";

/** JS: sends one manager command from an extension page and resolves with its reply ({ ok, result } or { ok, error }). */
export function managerCommandScript(command: string, data: unknown): string {
	return `${EXTENSION_API}.runtime.sendMessage({ Command: ${JSON.stringify(command)}, data: ${JSON.stringify(data)} })`;
}

/** JS: the id of the first tab on this origin, or null. */
export function tabIdScript(origin: string): string {
	return `${EXTENSION_API}.tabs.query({}).then((tabs) => { const tab = tabs.find((item) => item.url && item.url.startsWith(${JSON.stringify(origin)})); return tab ? tab.id : null; })`;
}

/** Runs one expression on the StyleShift options page, then goes back to the test page. */
async function inManagerPage<T>(ctx: ScenarioContext, expression: string): Promise<T> {
	await ctx.d.switchToTab(MANAGER_PAGE);
	try {
		return await ctx.d.evaluate<T>(expression);
	} finally {
		await ctx.d.switchToTab(ctx.pageUrl);
	}
}

/** Opens the StyleShift options page in a tab next to the test page (the settings window's Full Settings Page button). */
export async function openManagerPage(ctx: ScenarioContext): Promise<void> {
	await openSettings(ctx);
	await ctx.act(clickByTextScript(BUTTON, FULL_SETTINGS_BUTTON));
	await ctx.d.switchToTab(MANAGER_PAGE);
	await ctx.d.switchToTab(ctx.pageUrl);
}

/** Sends a manager command (installPack, removePack, listPacks, sendPackCommand) from the options page and returns its result. */
export async function managerCommand<T>(ctx: ScenarioContext, command: string, data: unknown): Promise<T> {
	const reply = await inManagerPage<ManagerReply>(ctx, managerCommandScript(command, data));
	if (!reply.ok) throw new Error(`${command} failed: ${reply.error}`);
	return reply.result as T;
}

/** The id of the test page's tab, read from the options page. */
export async function pageTabId(ctx: ScenarioContext): Promise<number> {
	const id = await inManagerPage<number | null>(ctx, tabIdScript(ctx.origin));
	if (id === null) throw new Error(`No tab on ${ctx.origin}`);
	return id;
}

/** Installs a pack object from the options page. `origin` holds repo, ownerId and repoId (none means a local install). The reply holds the pack id and version. */
export function installPack(
	ctx: ScenarioContext,
	pack: PackObject,
	origin: Record<string, unknown> = {},
): Promise<{ id: string; version: string }> {
	return managerCommand(ctx, "installPack", { ...origin, pack });
}

/** Removes one pack with its data and ports (the manager's removePack command). */
export function removePack(ctx: ScenarioContext, id: string): Promise<boolean> {
	return managerCommand(ctx, "removePack", { id });
}

/** The installed packs, without their tokens (the manager's listPacks command). */
export function listPacks(ctx: ScenarioContext): Promise<unknown[]> {
	return managerCommand(ctx, "listPacks", {});
}

/** JS: the id and token of every installed pack, read from the background's pack store. */
const PACK_TOKENS_SCRIPT = `new Promise((resolve, reject) => {
	const request = indexedDB.open("styleshift-packs", 1);
	request.onerror = () => reject(request.error);
	request.onsuccess = () => {
		const db = request.result;
		const read = db.transaction("packs", "readonly").objectStore("packs").getAll();
		read.onerror = () => reject(read.error);
		read.onsuccess = () => {
			db.close();
			resolve(read.result.map((pack) => ({ id: pack.id, token: pack.token })));
		};
	};
})`;

/** The id and token of every installed pack. The tokens are in no page and no storage area, so only the background's store has them. */
export async function packTokens(ctx: ScenarioContext): Promise<{ id: string; token: string }[]> {
	return ctx.d.extensionEvaluate<{ id: string; token: string }[]>(PACK_TOKENS_SCRIPT);
}

/** Sends one app command to one pack, in the test page's tab. Retries while the pack's port is not open yet. */
export async function sendPackCommand(ctx: ScenarioContext, packId: string, command: string): Promise<void> {
	const tabId = await pageTabId(ctx);
	const deadline = Date.now() + STEP_TIMEOUT_MS;
	while (!(await trySendPackCommand(ctx, packId, tabId, command))) {
		if (Date.now() >= deadline) throw new Error(`Timed out waiting for the pack "${packId}" to run in the test page`);
		await Bun.sleep(RETRY_INTERVAL_MS);
	}
}

/** One send. False when the pack has no port in the tab yet; any other failure is thrown. */
async function trySendPackCommand(
	ctx: ScenarioContext,
	packId: string,
	tabId: number,
	command: string,
): Promise<boolean> {
	try {
		await managerCommand(ctx, "sendPackCommand", { id: packId, tabId, command });
		return true;
	} catch (error) {
		if (String(error).includes(NOT_RUNNING_TEXT)) return false;
		throw error;
	}
}

/** Everything in extension storage (chrome.storage.local), as one object. */
export async function readAllStorage(ctx: ScenarioContext): Promise<Record<string, unknown>> {
	return JSON.parse(await ctx.storage());
}

/** A context whose selectors use the pack's class prefix: the pack id and a dash, as the pack runtime names its classes. */
export function packContext(ctx: ScenarioContext, pack: PackObject): ScenarioContext {
	const info: ExtensionInfo = { id: pack.id, prefix: `${pack.id}-`, name: pack.name };
	return scenarioContext(ctx.d, ctx.browser, ctx.pageUrl, [info]);
}

/** Builds a project as a pack with the StyleShift CLI and reads the pack object it wrote. */
export async function buildPack(project: string): Promise<PackObject> {
	const proc = Bun.spawn(["bun", CLI_MAIN, "pack", "--project", project], {
		cwd: REPO,
		stdout: "pipe",
		stderr: "pipe",
	});
	const [code, output] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
	if (code !== 0) throw new Error(`Pack build of ${project} failed: ${output}`);
	return JSON.parse(await Bun.file(path.join(project, PACK_FILE)).text());
}

/** The same pack object, set to run on the test page (its matches are the test page's address). */
export function packForTestPage(pack: PackObject): PackObject {
	return { ...pack, matches: [TEST_PAGE_MATCH] };
}
