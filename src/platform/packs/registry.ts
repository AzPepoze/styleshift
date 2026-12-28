import { logger } from "#shared/logger";
import type { InstalledPack } from "../../manager/types";
import { errorText, extensionApi } from "./api";
import { packScript } from "./packScript";
import type { PackStore } from "../../manager/store";
import type { EngineFiles } from "./types";

// ============================
// Config
// ============================

const RUNTIME_PATH = "runtime/pack-runtime.js";
const CSS_PATH = "style.css";

// ============================
// Types
// ============================

type UserScriptsApi = {
	register(scripts: unknown[]): Promise<void>;
	unregister(filter: { ids: string[] }): Promise<void>;
	getScripts(): Promise<{ id: string }[]>;
	configureWorld?(config: { worldId: string; messaging: boolean }): Promise<void>;
};

// ============================
// State
// ============================

/** Registry steps run one after another. A failed step does not stop the steps after it. */
let queue: Promise<unknown> = Promise.resolve();

// ============================
// Helpers
// ============================

function enqueue<T>(step: () => Promise<T>): Promise<T> {
	const result = queue.then(step);
	queue = result.catch(() => undefined);
	return result;
}

/** The user scripts API, or null when the browser or the manifest does not give it (a project without packs). */
function userScripts(): UserScriptsApi | null {
	return (extensionApi() as unknown as { userScripts?: UserScriptsApi }).userScripts ?? null;
}

async function readExtensionFile(path: string): Promise<string> {
	const response = await fetch(extensionApi().runtime.getURL(path));
	return response.text();
}

async function readEngineFiles(): Promise<EngineFiles> {
	const [runtimeText, css] = await Promise.all([readExtensionFile(RUNTIME_PATH), readExtensionFile(CSS_PATH)]);
	return { runtimeText, css, base: extensionApi().runtime.getURL("") };
}

async function registeredIds(scripts: UserScriptsApi): Promise<string[]> {
	return (await scripts.getScripts()).map((script) => script.id);
}

function packJs(installed: InstalledPack, engine: EngineFiles): { code: string }[] {
	const js = [{ code: packScript(engine, installed) }];
	if (installed.pack.code !== undefined) js.push({ code: installed.pack.code });
	return js;
}

async function unregisterOne(scripts: UserScriptsApi, id: string): Promise<void> {
	if (!(await registeredIds(scripts)).includes(id)) return;
	await scripts.unregister({ ids: [id] });
}

/** Registers one pack in its own world, replacing an older registration. The caller holds the queue. */
async function registerOne(scripts: UserScriptsApi, installed: InstalledPack, engine: EngineFiles): Promise<void> {
	await unregisterOne(scripts, installed.id);
	await scripts.configureWorld?.({ worldId: installed.id, messaging: true });
	await scripts.register([
		{
			id: installed.id,
			worldId: installed.id,
			matches: installed.pack.matches,
			runAt: installed.pack.runAt,
			allFrames: installed.pack.allFrames,
			js: packJs(installed, engine),
		},
	]);
}

/** Registers one pack, and logs and skips it when it fails, so the other packs still register. */
async function registerEach(scripts: UserScriptsApi, installed: InstalledPack, engine: EngineFiles): Promise<void> {
	try {
		await registerOne(scripts, installed, engine);
	} catch (error) {
		logger.error("packs", `Could not register the pack "${installed.id}":`, errorText(error));
	}
}

// ============================
// Main logic
// ============================

/** Removes one pack's registered script, when there is one. */
export function unregisterPack(id: string): Promise<void> {
	return enqueue(async () => {
		const scripts = userScripts();
		if (scripts) await unregisterOne(scripts, id);
	});
}

/** Registers one pack: its own world, its runtime and its code, with the token as an argument. */
export function registerPack(installed: InstalledPack): Promise<void> {
	return enqueue(async () => {
		const scripts = userScripts();
		if (!scripts) return;
		const engine = await readEngineFiles();
		await registerOne(scripts, installed, engine);
	});
}

/** Replaces every registered pack with the enabled packs in the store. Runs on install, update and browser start. */
export function registerAllPacks(store: PackStore): Promise<void> {
	return enqueue(async () => {
		const scripts = userScripts();
		if (!scripts) return;
		const existing = await registeredIds(scripts);
		if (existing.length > 0) await scripts.unregister({ ids: existing });
		const engine = await readEngineFiles();
		for (const installed of await store.list()) {
			if (installed.enabled) await registerEach(scripts, installed, engine);
		}
	});
}
