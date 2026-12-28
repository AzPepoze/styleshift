// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { assertVariableNames, defineConfig, findWrongVariableNames } from "#api/config";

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

const ITEMS = [
	{
		category: "Look",
		settings: [{ type: "numberSlide", id: "Accent", name: "Accent", value: 1, varCss: "--accent" }],
	},
];

test("assertVariableNames refuses an explicit name without the project prefix, with the right text", () => {
	expect(() => assertVariableNames("newtube", ITEMS)).toThrow(
		'The setting "Accent" uses the CSS variable "--accent". Start it with "--newtube-", or add it to keepVariables in styleshift.config.ts.',
	);
});

test("assertVariableNames allows a name that starts with the project prefix", () => {
	const items = [
		{
			category: "Look",
			settings: [{ type: "color", id: "Accent", name: "Accent", value: "#fff", varCss: "--newtube-accent" }],
		},
	];
	expect(() => assertVariableNames("newtube", items)).not.toThrow();
});

test("assertVariableNames allows a kept name in its explicit form", () => {
	expect(() => assertVariableNames("newtube", ITEMS, ["--accent"])).not.toThrow();
});

test("assertVariableNames reports every wrong setting, one line each", () => {
	const items = [
		{
			category: "Look",
			settings: [
				{ type: "numberSlide", id: "Accent", name: "Accent", value: 1, varCss: "--accent" },
				{ type: "color", id: "Back", name: "Back", value: "#fff", varCss: "--back" },
			],
		},
	];
	expect(() => assertVariableNames("newtube", items)).toThrow(/Accent.*\n.*Back/s);
	expect(findWrongVariableNames("newtube", items).map((entry) => entry.rightName)).toEqual([
		"--newtube-Accent",
		"--newtube-Back",
	]);
});
