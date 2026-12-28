import type { InstalledPack } from "../../manager/types";
import { scopeNames } from "../../shared/scopeNames";
import { PACK_CONFIG_ARG, PACK_TOKEN_ARG, packStorageKey } from "./constants";
import type { PackRuntimeConfig } from "./types";

// ============================
// Helpers
// ============================

function packConfig(installed: InstalledPack, engineBase: string): PackRuntimeConfig {
	return {
		id: installed.id,
		name: installed.pack.name,
		version: installed.pack.version,
		storageKey: packStorageKey(installed.id),
		engineBase,
		assets: installed.pack.assets ?? {},
		keepVariables: installed.pack.keepVariables,
	};
}

// ============================
// Main logic
// ============================

/**
 * Text of the runtime script for one pack: the shared runtime with the pack's names, and the pack's config and token
 * as arguments of a wrapper function. `engineBase` is the extension URL the engine files are read from.
 */
export function packScript(runtimeText: string, installed: InstalledPack, engineBase: string): string {
	const scoped = scopeNames(runtimeText, installed.id);
	const config = JSON.stringify(packConfig(installed, engineBase));
	return `(function (${PACK_CONFIG_ARG}, ${PACK_TOKEN_ARG}) {\n${scoped}\n})(${config}, ${JSON.stringify(installed.token)});\n`;
}
