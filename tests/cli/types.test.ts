// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import * as fs from "fs";
import { expect, test } from "bun:test";
import { isTypesCurrent, bundleTypes } from "../../cli/shared/types-bundle";
import { TYPES_FILE } from "../../cli/shared/paths";

test("types/index.d.ts matches src/index.ts (run `styleshift types` after changing the API)", async () => {
	expect(await isTypesCurrent()).toBe(true);
}, 120000);

test("types/index.d.ts is self-contained: no '#' or relative imports", () => {
	const text = fs.readFileSync(TYPES_FILE, "utf8");
	expect(text).not.toMatch(/from ["']#/);
	expect(text).not.toMatch(/from ["']\.\.?\//);
});

test("bundleTypes exports the public API", async () => {
	const text = await bundleTypes();
	expect(text).toContain("export declare function defineExtension");
	expect(text).toContain("export declare function parsePack");
});
