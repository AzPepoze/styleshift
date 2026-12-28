import type { InstalledPack } from "../../manager/types";
import { extensionApi } from "./api";
import { packScript } from "./packScript";
import type { PackStore } from "./store";

// ============================
// Config
// ============================

const RUNTIME_PATH = "runtime/pack-runtime.js";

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
// Helpers
// ============================

/** The user scripts API, or null when the browser or the manifest does not give it (a project without packs). */
function userScripts(): UserScriptsApi | null {
	return (extensionApi() as unknown as { userScripts?: UserScriptsApi }).userScripts ?? null;
}

async function readRuntimeText(): Promise<string> {
	const response = await fetch(extensionApi().runtime.getURL(RUNTIME_PATH));
	return response.text();
}

async function registeredIds(scripts: UserScriptsApi): Promise<string[]> {
	return (await scripts.getScripts()).map((script) => script.id);
}

function packJs(installed: InstalledPack, runtimeText: string): { code: string }[] {
	const js = [{ code: packScript(runtimeText, installed, extensionApi().runtime.getURL("")) }];
	if (installed.pack.code !== undefined) js.push({ code: installed.pack.code });
	return js;
}

// ============================
// Main logic
// ============================

/** Removes one pack's registered script, when there is one. */
export async function unregisterPack(id: string): Promise<void> {
	const scripts = userScripts();
	if (!scripts || !(await registeredIds(scripts)).includes(id)) return;
	await scripts.unregister({ ids: [id] });
}

/** Registers one pack: its own world, its runtime and its code, with the token as an argument. Replaces an older registration. */
export async function registerPack(installed: InstalledPack): Promise<void> {
	const scripts = userScripts();
	if (!scripts) return;
	const runtimeText = await readRuntimeText();
	await unregisterPack(installed.id);
	await scripts.configureWorld?.({ worldId: installed.id, messaging: true });
	await scripts.register([
		{
			id: installed.id,
			worldId: installed.id,
			matches: installed.pack.matches,
			runAt: installed.pack.runAt,
			allFrames: installed.pack.allFrames,
			js: packJs(installed, runtimeText),
		},
	]);
}

/** Replaces every registered pack with the enabled packs in the store. Runs on install, update and browser start. */
export async function registerAllPacks(store: PackStore): Promise<void> {
	const scripts = userScripts();
	if (!scripts) return;
	const existing = await registeredIds(scripts);
	if (existing.length > 0) await scripts.unregister({ ids: existing });
	for (const installed of await store.list()) {
		if (installed.enabled) await registerPack(installed);
	}
}
