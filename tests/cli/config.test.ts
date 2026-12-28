// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { defineConfig } from "../../src/api/config";

const BASE = { id: "demo", name: "Demo", version: "1.0.0", matches: ["<all_urls>"] };

test("defineConfig accepts a config with entry only", () => {
	expect(defineConfig({ ...BASE, entry: "src/index.ts" }).entry).toBe("src/index.ts");
});

test("defineConfig accepts a config with data only", () => {
	expect(defineConfig({ ...BASE, data: "data.json" }).data).toBe("data.json");
});

test("defineConfig rejects a config with neither entry nor data", () => {
	expect(() => defineConfig(BASE)).toThrow('needs exactly one of "entry" or "data"');
});

test("defineConfig rejects a config with both entry and data", () => {
	expect(() => defineConfig({ ...BASE, entry: "src/index.ts", data: "data.json" })).toThrow(
		'needs exactly one of "entry" or "data"',
	);
});
