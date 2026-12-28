// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { defineConfig } from "#api/config";

const BASE = { name: "Demo", version: "1.0.0", matches: ["<all_urls>"], entry: "src/index.ts" };

test("defineConfig accepts a lowercase id with digits and dashes", () => {
	expect(defineConfig({ ...BASE, id: "my-site-2" }).id).toBe("my-site-2");
});

test("defineConfig rejects ids that break the id pattern", () => {
	for (const id of ["", "Upper", "1starts-with-digit", "has_underscore", "has space"]) {
		expect(() => defineConfig({ ...BASE, id })).toThrow("Invalid project id");
	}
});

test("defineConfig accepts keepVariables made of CSS variable names", () => {
	expect(defineConfig({ ...BASE, id: "newtube", keepVariables: ["--accent"] }).keepVariables).toEqual(["--accent"]);
});

test("defineConfig rejects keepVariables that are not CSS variable names", () => {
	for (const keepVariables of [["accent"], ["--has space"], "--accent"]) {
		expect(() => defineConfig({ ...BASE, id: "newtube", keepVariables })).toThrow("keepVariables must list");
	}
});
