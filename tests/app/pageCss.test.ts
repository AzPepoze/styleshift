// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { DEFAULT_ZOOM, pageFontCss, pageZoomCss } from "../../app/src/pageCss";

test("the defaults add no CSS to a page", () => {
	expect(pageZoomCss(DEFAULT_ZOOM)).toBe("");
	expect(pageZoomCss(null)).toBe("");
	expect(pageFontCss("")).toBe("");
	expect(pageFontCss(null)).toBe("");
});

test("a changed zoom and font give CSS", () => {
	expect(pageZoomCss(150)).toBe("html { zoom: 1.5; }");
	expect(pageFontCss("Georgia, serif")).toBe("html { font-family: Georgia, serif !important; }");
});
