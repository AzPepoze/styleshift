// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { buildNames } from "#runtime/names";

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
