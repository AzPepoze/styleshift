// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { packScript } from "#platform/packs/packScript";

const installed = {
	id: "notes",
	pack: { name: "Notes", version: "2.1.0" },
	token: "tok-123",
};

test("scopes the framework names with the pack id", () => {
	const text = packScript(`var css = ".styleshift-main"; var b = "styleshift-x";`, installed, "");
	expect(text).toContain(`".notes-main"`);
	expect(text).toContain(`"notes-x"`);
	expect(text).not.toContain("styleshift-");
});

test("passes config and token as arguments of the wrapper function", () => {
	const text = packScript("var a = 1;", installed, "chrome-extension://x/");
	expect(text.startsWith("(function (STYLESHIFT_CONFIG, STYLESHIFT_PACK_TOKEN) {")).toBe(true);
	const call = text.slice(text.lastIndexOf("})(") + 3).trim();
	expect(call).toBe(
		`{"id":"notes","name":"Notes","version":"2.1.0","storageKey":"pack:notes","engineBase":"chrome-extension://x/","assets":{}}, "tok-123");`,
	);
});

test("keeps the runtime text unchanged apart from the scoped names", () => {
	const runtime = "(() => { return 42; })();";
	expect(packScript(runtime, installed, "")).toContain(runtime);
});

test("passes the variable names the pack keeps", () => {
	const keeping = { ...installed, pack: { ...installed.pack, keepVariables: ["--accent"] } };
	expect(packScript("", keeping, "")).toContain(`"keepVariables":["--accent"]`);
});
