import { expect, test } from "bun:test";
import { SaveFileError, buildSaveFile, parseSaveFile, saveFileName } from "#runtime/theme/saveFile";
import type { Save } from "#runtime/theme/saves";

const SAVE: Save = {
	id: "s1",
	name: "Ocean/Night",
	source: "user",
	settings: { MainThemeColor: "#123456" },
	items: [
		{
			label: "Extra",
			settings: [{ id: "A", clickFunction: "return 1", constantCss: "a{}", varCss: 5 }],
		},
	],
	createdAt: 1,
	updatedAt: 1,
};

test("the file name replaces slashes and keeps the save extension", () => {
	expect(saveFileName("Ocean/Night")).toBe("Ocean_Night.styleshift.json");
});

test("a built file has the format, version and project id, and no script fields at any depth", () => {
	const { file, removedScriptFields } = buildSaveFile(SAVE, "demo");
	expect(file.format).toBe("styleshift.save");
	expect(file.version).toBe(1);
	expect(file.project).toBe("demo");
	expect(file.name).toBe("Ocean/Night");
	expect(file.items[0].settings[0]).toEqual({ id: "A", constantCss: "a{}" });
	expect(removedScriptFields).toBe(2);
});

test("a file parses back with its settings and items", () => {
	const { file } = buildSaveFile(SAVE, "demo");
	const parsed = parseSaveFile(JSON.stringify(file), "demo");
	expect(parsed.name).toBe("Ocean/Night");
	expect(parsed.settings).toEqual({ MainThemeColor: "#123456" });
	expect(parsed.removedScriptFields).toBe(0);
});

test("an imported file drops script fields at depth and counts them", () => {
	const text = JSON.stringify({
		format: "styleshift.save",
		version: 1,
		project: "demo",
		name: "Shared",
		settings: {},
		items: [{ label: "X", settings: [{ id: "B", uiFunction: "x", nested: { setupFunction: "y", varCss: 3 } }] }],
	});
	const parsed = parseSaveFile(text, "demo");
	expect(parsed.removedScriptFields).toBe(3);
	expect(JSON.stringify(parsed.items)).not.toContain("Function");
	expect(parsed.items[0].settings[0]).toEqual({ id: "B", nested: {} });
});

test("a file for another project is refused with the project ids in the message", () => {
	const { file } = buildSaveFile(SAVE, "other");
	expect(() => parseSaveFile(JSON.stringify(file), "demo")).toThrow("This save is for other, not for demo.");
});

test("a file with the wrong format or version is refused", () => {
	const { file } = buildSaveFile(SAVE, "demo");
	expect(() => parseSaveFile(JSON.stringify({ ...file, format: "zip" }), "demo")).toThrow();
	expect(() => parseSaveFile(JSON.stringify({ ...file, version: 2 }), "demo")).toThrow();
});

test("a file with wrong types is refused", () => {
	const { file } = buildSaveFile(SAVE, "demo");
	expect(() => parseSaveFile(JSON.stringify({ ...file, settings: [] }), "demo")).toThrow();
	expect(() => parseSaveFile(JSON.stringify({ ...file, items: "x" }), "demo")).toThrow();
	expect(() => parseSaveFile(JSON.stringify({ ...file, name: " " }), "demo")).toThrow();
	expect(() => parseSaveFile("not json", "demo")).toThrow("not valid JSON");
});

test("a refused file throws SaveFileError", () => {
	expect(() => parseSaveFile("not json", "x")).toThrow(SaveFileError);
});
