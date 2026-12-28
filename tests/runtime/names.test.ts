// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { buildDefaultVarName, buildNames } from "#runtime/names";

test("two ids never share a class prefix, event prefix, storage key or ui attribute", () => {
	const first = buildNames("aaa");
	const second = buildNames("bbb");
	for (const key of [
		"cssPrefix",
		"windowKey",
		"eventPrefix",
		"storageKey",
		"uiIdAttribute",
		"trustedTypesPolicyPrefix",
	]) {
		expect(first[key]).not.toBe(second[key]);
	}
	expect(first.storeEvents.install).not.toBe(second.storeEvents.install);
});

test("names are built from the id", () => {
	expect(buildNames("demo").storageKey).toBe("demo");
	expect(buildNames("demo").uiIdAttribute).toBe("demo-ui-id");
});

test("a setting's default variable starts with the project id", () => {
	expect(buildDefaultVarName("newtube", "accent")).toBe("--newtube-accent");
});

test("a kept variable name is also the default name of the setting with that id", () => {
	expect(buildDefaultVarName("newtube", "accent", ["--accent"])).toBe("--accent");
	expect(buildDefaultVarName("newtube", "other", ["--accent"])).toBe("--newtube-other");
});

test("two projects with the same setting id get different default variables", () => {
	expect(buildDefaultVarName("first", "DemoColor")).not.toBe(buildDefaultVarName("second", "DemoColor"));
});
