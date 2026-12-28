// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { JSDOM } from "jsdom";
import { afterAll, beforeAll, expect, test } from "bun:test";

// DOMPurify reads the global window when it loads, so the DOM is set up before the helper is imported.
let sanitizeHtml;

beforeAll(async () => {
	const dom = new JSDOM("<!doctype html><html><body></body></html>");
	globalThis.window = dom.window;
	globalThis.document = dom.window.document;
	({ sanitizeHtml } = await import("../../src/shared/utils/sanitizeHtml"));
});

afterAll(() => {
	delete globalThis.window;
	delete globalThis.document;
});

test("drops an img onerror handler", () => {
	const result = sanitizeHtml('<img src="x" onerror="alert(1)">');
	expect(result).not.toContain("onerror");
	expect(result).not.toContain("alert");
});

test("drops an svg onload handler", () => {
	const result = sanitizeHtml('<svg onload="alert(1)"><circle r="5"></circle></svg>');
	expect(result).not.toContain("onload");
	expect(result).not.toContain("alert");
});

test("drops a javascript: link target and keeps the text", () => {
	const result = sanitizeHtml('<a href="javascript:alert(1)">click</a>');
	expect(result).not.toContain("javascript:");
	expect(result).toContain("click");
});

test("drops an iframe with srcdoc", () => {
	const result = sanitizeHtml('<iframe srcdoc="<script>alert(1)</script>"></iframe>');
	expect(result).not.toContain("iframe");
	expect(result).not.toContain("srcdoc");
	expect(result).not.toContain("alert");
});

test("drops a style element", () => {
	const result = sanitizeHtml("<style>body { display: none; }</style><p>text</p>");
	expect(result).not.toContain("<style");
	expect(result).toContain("<p>text</p>");
});

test("drops script elements", () => {
	expect(sanitizeHtml("<p>a</p><script>alert(1)</script>")).toBe("<p>a</p>");
});

test("drops object, embed and form elements", () => {
	const result = sanitizeHtml('<object data="x.swf"></object><embed src="y"><form action="z"><input name="q"></form>');
	expect(result).not.toContain("<object");
	expect(result).not.toContain("<embed");
	expect(result).not.toContain("<form");
});

test("keeps bold text, a link and an image", () => {
	const result = sanitizeHtml(
		'<b>Bold</b> text <a href="https://example.com/page">link</a> <img src="https://example.com/a.png" alt="pic">',
	);
	expect(result).toContain("<b>Bold</b>");
	expect(result).toContain('href="https://example.com/page"');
	expect(result).toContain('src="https://example.com/a.png"');
});

test("keeps plain text unchanged", () => {
	expect(sanitizeHtml("Just text")).toBe("Just text");
});
