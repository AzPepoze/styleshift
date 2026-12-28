// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import * as path from "path";
import { isFrameworkFile, scopeNames, scopeNamesPreprocessor } from "../../cli/shared/scopeNames";
import { ROOT, SRC } from "../../cli/shared/paths";
import { SAVE_FILE_FORMAT } from "../../src/runtime/theme/saveFile";

test("the reserved token is replaced in selectors, ids, custom properties, strings and attributes", () => {
	expect(scopeNames(".styleshift-main {}", "aaa")).toBe(".aaa-main {}");
	expect(scopeNames("#styleshift-x", "aaa")).toBe("#aaa-x");
	expect(scopeNames("--styleshift-angle: 1", "aaa")).toBe("--aaa-angle: 1");
	expect(scopeNames('font-family: "styleshift-icons"', "aaa")).toBe('font-family: "aaa-icons"');
	expect(scopeNames("data-styleshift-window-id", "aaa")).toBe("data-aaa-window-id");
});

test("names that only contain the token inside a word, or do not start with a letter, are left alone", () => {
	expect(scopeNames("mystyleshift-x", "aaa")).toBe("mystyleshift-x");
	expect(scopeNames("styleshift-1", "aaa")).toBe("styleshift-1");
	expect(scopeNames("styleshift-Main", "aaa")).toBe("styleshift-Main");
});

test("only files inside the framework src folder are framework files", () => {
	expect(isFrameworkFile(path.join(SRC, "runtime/names.ts"))).toBe(true);
	expect(isFrameworkFile(path.join(ROOT, "app/src/index.ts"))).toBe(false);
});

test("the svelte preprocess scopes framework files and leaves project files unchanged", async () => {
	const preprocess = scopeNamesPreprocessor("aaa");
	const framework = await preprocess.markup({ content: ".styleshift-x {}", filename: path.join(SRC, "x.svelte") });
	const project = await preprocess.markup({ content: ".styleshift-x {}", filename: path.join(ROOT, "app/x.svelte") });
	expect(framework.code).toBe(".aaa-x {}");
	expect(project).toBeUndefined();
});

test("the save file format has no reserved token, so the build leaves it unchanged", () => {
	expect(scopeNames(SAVE_FILE_FORMAT, "aaa")).toBe(SAVE_FILE_FORMAT);
});
