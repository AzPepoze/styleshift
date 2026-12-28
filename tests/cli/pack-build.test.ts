// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { buildRuntimeShim } from "../../cli/shared/pack-build";
import { listValueExports } from "../../cli/shared/exports";
import { INDEX_FILE } from "../../cli/shared/paths";

test("listValueExports lists runtime values and skips type-only exports", () => {
	const names = listValueExports(INDEX_FILE);
	expect(names).toContain("defineExtension");
	expect(names).toContain("createNotification");
	expect(names).not.toContain("Category");
	expect(names).not.toContain("StyleShiftConfig");
});

test("buildRuntimeShim reads each export from the installed runtime global", () => {
	const shim = buildRuntimeShim(["defineExtension", "sleep"]);
	expect(shim).toContain("globalThis.__styleshiftRuntime");
	expect(shim).toContain("export const defineExtension = runtime.defineExtension;");
	expect(shim).toContain("export const sleep = runtime.sleep;");
});
