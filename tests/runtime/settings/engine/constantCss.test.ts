// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { resolveConstantCss } from "#runtime/settings/engine/constantCss";

test("a function builds the CSS from the value, text is used as it is, nothing gives no CSS", () => {
	expect(resolveConstantCss((value) => `a { width: ${value}px; }`, 5)).toBe("a { width: 5px; }");
	expect(resolveConstantCss("b {}", 5)).toBe("b {}");
	expect(resolveConstantCss(undefined, 5)).toBe("");
});
