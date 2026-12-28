import { getDocumentHead } from "#runtime/helpers/domHelpers";
import type { AppCommand, BackgroundCommand } from "./commands";
import type { Platform, RunUserCodeResult, StorageArea } from "./platform";
import { setPlatform } from "./platform";
import { createPackChannel, type PackChannel } from "./packs/channel";
import type { PackRuntimeConfig } from "./packs/types";

// ============================
// Config
// ============================

const USER_CODE_MESSAGE = "Custom JavaScript is not supported in packs yet.";
const MODULE_DIR = "modules";
const IMPORT_ERROR_PREFIX = "A pack can't load this module in its user script world:";

// ============================
// Helpers
// ============================

/** Storage of one pack: the background keeps every field under the pack's own storage key. */
function createStorageArea(config: PackRuntimeConfig, channel: PackChannel): StorageArea {
	const key = config.storageKey;
	return {
		get: (field) => channel.request<unknown>("storageGet", { key, field }),
		set: async (field, value) => {
			await channel.request("storageSet", { key, field, value });
		},
		remove: async (field) => {
			await channel.request("storageRemove", { key, field });
		},
		clear: async () => {
			await channel.request("storageClear", { key });
		},
		onChanged: (callback) => channel.onChanges(callback),
	};
}

async function importEngineModule(config: PackRuntimeConfig, name: string): Promise<any> {
	const url = `${config.engineBase}${MODULE_DIR}/${name}.js`;
	try {
		const module = await import(url);
		return module.default?.default || module.default;
	} catch (error) {
		throw new Error(`${IMPORT_ERROR_PREFIX} ${error instanceof Error ? error.message : String(error)}`);
	}
}

function userCodeUnsupported(): RunUserCodeResult {
	return { ok: false, reason: "unsupported", message: USER_CODE_MESSAGE };
}

// ============================
// Main logic
// ============================

/** Builds the Platform of one pack's user script world. The pack's token is only in this closure. */
export function createUserScriptPlatform(config: PackRuntimeConfig, token: string): Platform {
	const channel = createPackChannel(token);
	return {
		kind: "userScript",
		isSettingsPage: false,
		version: config.version,
		assetUrl(path) {
			return config.assets[path] ?? `${config.engineBase}${path}`;
		},
		storage: createStorageArea(config, channel),
		isActive: () => channel.isInstalled(),
		send: <T>(command: BackgroundCommand, data?: unknown) => channel.request<T>(command, data),
		onCommand: (callback: (command: AppCommand) => void) => channel.onCommand(callback),
		importModule: (name) => importEngineModule(config, name),
		createWorker: async () => null,
		runUserCode: async () => userCodeUnsupported(),
	};
}

/** The browser loads the engine's base styles only under StyleShift's own names, so each pack adds its copy. */
async function addEngineStyles(css: string): Promise<void> {
	const style = document.createElement("style");
	style.textContent = css;
	(await getDocumentHead()).prepend(style);
}

/** Installs the user script platform for this pack. Call once, before the engine starts. */
export function installUserScriptPlatform(config: PackRuntimeConfig, token: string): void {
	setPlatform(createUserScriptPlatform(config, token));
	void addEngineStyles(config.engineCss);
}
