// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { createSvelteCompilerOptions } from "../../cli/shared/svelte";
import { packScript } from "#platform/packs/packScript";

const engine = (runtimeText, css = "", base = "") => ({ runtimeText, css, base });

const installed = {
	id: "notes",
	pack: { name: "Notes", version: "2.1.0" },
	token: "tok-123",
};

test("scopes the framework names with the pack id", () => {
	const text = packScript(engine(`var css = ".styleshift-main"; var b = "styleshift-x";`), installed);
	expect(text).toContain(`".notes-main"`);
	expect(text).toContain(`"notes-x"`);
	expect(text).not.toContain("styleshift-");
});

test("passes config and token as arguments of the wrapper function", () => {
	const text = packScript(engine("var a = 1;", "", "chrome-extension://x/"), installed);
	expect(text.startsWith("(function (STYLESHIFT_CONFIG, STYLESHIFT_PACK_TOKEN) {")).toBe(true);
	const call = text.slice(text.lastIndexOf("})(") + 3).trim();
	expect(call).toBe(
		`{"id":"notes","name":"Notes","version":"2.1.0","storageKey":"pack:notes","engineBase":"chrome-extension://x/","engineCss":"","assets":{}}, "tok-123");`,
	);
});

test("keeps the runtime text unchanged apart from the scoped names", () => {
	const runtime = "(() => { return 42; })();";
	expect(packScript(engine(runtime), installed)).toContain(runtime);
});

test("gives the pack its own copy of the base styles, under its names", () => {
	const text = packScript(engine("", ".styleshift-main{--styleshift-bg: red}"), installed);
	expect(text).toContain(`"engineCss":".notes-main{--notes-bg: red}"`);
});

test("gives every pack its own Svelte style ids", () => {
	const { cssHash } = createSvelteCompilerOptions("styleshift");
	const styleId = cssHash({ filename: "Window.svelte", name: "Window", css: "a{}" });
	const text = packScript(engine(`add({ hash: "${styleId}" });`), installed);
	expect(text).toContain(`"${styleId.replace("styleshift-", "notes-")}"`);
	expect(text).not.toContain(styleId);
});

test("passes the variable names the pack keeps", () => {
	const keeping = { ...installed, pack: { ...installed.pack, keepVariables: ["--accent"] } };
	expect(packScript(engine(""), keeping)).toContain(`"keepVariables":["--accent"]`);
});
