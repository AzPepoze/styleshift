import type { InstalledPack } from "../../manager/types";
import { scopeNames } from "../../shared/scopeNames";
import { PACK_CONFIG_ARG, PACK_TOKEN_ARG, packStorageKey } from "./constants";

// ============================
// Main logic
// ============================

/** Text of the runtime script for one pack: the shared runtime with the pack's names, and its config and token as arguments. */
export function packScript(runtimeText: string, installed: InstalledPack): string {
	const config = {
		id: installed.id,
		name: installed.pack.name,
		version: installed.pack.version,
		storageKey: packStorageKey(installed.id),
	};
	const scoped = scopeNames(runtimeText, installed.id);
	return `(function (${PACK_CONFIG_ARG}, ${PACK_TOKEN_ARG}) {\n${scoped}\n})(${JSON.stringify(config)}, ${JSON.stringify(installed.token)});\n`;
}
