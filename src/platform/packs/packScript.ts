import type { InstalledPack } from "../../manager/types";
import { scopeNames } from "../../shared/scopeNames";
import { PACK_CONFIG_ARG, PACK_TOKEN_ARG, packStorageKey } from "./constants";
import type { EngineFiles, PackRuntimeConfig } from "./types";

// ============================
// Helpers
// ============================

function packConfig(installed: InstalledPack, engine: EngineFiles): PackRuntimeConfig {
	return {
		id: installed.id,
		name: installed.pack.name,
		version: installed.pack.version,
		storageKey: packStorageKey(installed.id),
		engineBase: engine.base,
		engineCss: scopeNames(engine.css, installed.id),
		assets: installed.pack.assets ?? {},
		keepVariables: installed.pack.keepVariables,
	};
}

// ============================
// Main logic
// ============================

/**
 * Text of the runtime script for one pack: the shared runtime with the pack's names, and the pack's config and token
 * as arguments of a wrapper function.
 */
export function packScript(engine: EngineFiles, installed: InstalledPack): string {
	const scoped = scopeNames(engine.runtimeText, installed.id);
	const config = JSON.stringify(packConfig(installed, engine));
	return `(function (${PACK_CONFIG_ARG}, ${PACK_TOKEN_ARG}) {\n${scoped}\n})(${config}, ${JSON.stringify(installed.token)});\n`;
}
