// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { parsePack, parsePackData } from "../../src/api/pack";

const HEADER = {
	format: 1,
	id: "starter",
	name: "Starter",
	version: "1.2.3",
	runtime: "^1.0.0",
	matches: ["https://example.com/*"],
	runAt: "document_start",
	allFrames: false,
};
const CHECKBOX = { type: "checkbox", id: "Toggle", name: "Toggle", value: false, enableCss: "body { color: red; }" };
const CODE_PACK = { ...HEADER, code: "console.log(1);" };
const DATA_PACK = { ...HEADER, data: { items: [{ category: "Look", settings: [CHECKBOX] }] } };

function rejects(pack: unknown, message: string) {
	expect(() => parsePack(pack)).toThrow(message);
}

function rejectsData(data: unknown, message: string) {
	expect(() => parsePackData(data)).toThrow(message);
}

test("parsePack accepts a code pack and a data pack", () => {
	expect(parsePack(CODE_PACK).code).toBe("console.log(1);");
	expect(parsePack(DATA_PACK).data.items).toHaveLength(1);
});

test("parsePack requires exactly one of code or data", () => {
	rejects(HEADER, "must have exactly one of code or data");
	rejects({ ...CODE_PACK, ...DATA_PACK }, "must have exactly one of code or data");
});

test("parsePack rejects unknown keys at the top level", () => {
	rejects({ ...CODE_PACK, extra: true }, "extra is not a known key");
});

test("parsePack rejects unknown keys inside data", () => {
	const pack = { ...HEADER, data: { items: [{ category: "Look", settings: [{ ...CHECKBOX, colour: "red" }] }] } };
	rejects(pack, "data.items[0].settings[0].colour is not a known key");
});

test("parsePack rejects a bad id", () => {
	rejects({ ...CODE_PACK, id: "Bad_Id" }, "id must be a valid project id");
});

test("parsePack rejects a bad match pattern", () => {
	rejects({ ...CODE_PACK, matches: ["example.com"] }, "is not a valid match pattern: example.com");
});

test("parsePack accepts <all_urls> and file match patterns", () => {
	expect(parsePack({ ...CODE_PACK, matches: ["<all_urls>", "file:///*"] }).matches).toHaveLength(2);
});

test("parsePack rejects a version that is not semver", () => {
	rejects({ ...CODE_PACK, version: "1.2" }, "version must be a semver version like 1.2.3");
});

test("parsePack rejects a runtime range that is not a major caret range", () => {
	rejects({ ...CODE_PACK, runtime: "1.0.0" }, 'runtime must be a range like "^1.0.0"');
});

test("parsePack rejects wrong types", () => {
	rejects({ ...CODE_PACK, allFrames: "no" }, "allFrames must be a boolean");
	rejects({ ...CODE_PACK, runAt: "later" }, "runAt must be one of");
});

test("parsePack rejects a code file over 5 MB", () => {
	rejects({ ...CODE_PACK, code: "x".repeat(5 * 1024 * 1024 + 1) }, "code is larger than 5 MB");
});

test("parsePack rejects an asset that is not a data: URI", () => {
	rejects(
		{ ...CODE_PACK, assets: { "logo.png": "https://example.com/logo.png" } },
		"assets.logo.png must be a data: URI",
	);
});

test("parsePackData rejects a script field on a setting, with its path", () => {
	const data = {
		items: [{ category: "Look", settings: [CHECKBOX, { ...CHECKBOX, id: "Click", clickFunction: "x" }] }],
	};
	rejectsData(data, "data.items[0].settings[1].clickFunction is not allowed in a pack without code");
});

test("parsePackData rejects a script field inside options", () => {
	const data = {
		items: [
			{
				category: "Look",
				settings: [
					{
						type: "dropdown",
						id: "Mode",
						name: "Mode",
						value: "a",
						options: [{ label: "A", value: "a", enableFunction: "x" }],
					},
				],
			},
		],
	};
	rejectsData(data, "data.items[0].settings[0].options[0].enableFunction is not allowed in a pack without code");
});

test("parsePackData rejects a non-string constantCss", () => {
	const data = {
		items: [
			{
				category: "Look",
				settings: [{ type: "numberSlide", id: "Size", name: "Size", value: 1, constantCss: () => "" }],
			},
		],
	};
	rejectsData(data, "data.items[0].settings[0].constantCss is not allowed in a pack without code");
});

test("parsePackData rejects script fields nested in presets", () => {
	const data = {
		items: [CHECKBOX].map(() => ({ category: "Look", settings: [CHECKBOX] })),
		presets: [
			{
				id: "p1",
				name: "Preset",
				settings: {},
				items: [{ category: "Extra", settings: [{ ...CHECKBOX, id: "Hook", setupFunction: "x" }] }],
			},
		],
	};
	rejectsData(data, "data.presets[0].items[0].settings[0].setupFunction is not allowed in a pack without code");
});

test("parsePackData accepts separators, grouped categories and presets", () => {
	const data = {
		items: [
			{ isHeader: true, label: "Section" },
			{ category: { icon: "palette", label: "Look" }, layout: "grid", settings: [{ type: "text", html: "Hi" }] },
		],
		defaults: { Toggle: true },
		presets: [{ id: "p1", name: "Preset", settings: { Toggle: true }, previewImage: "data:image/png;base64,AA==" }],
	};
	expect(parsePackData(data).items).toHaveLength(2);
});

test("parsePack and parsePackData reject inherited names as keys", () => {
	for (const name of ["constructor", "toString"]) {
		rejects({ ...CODE_PACK, [name]: 1 }, `${name} is not a known key`);
		rejectsData(
			{ items: [{ category: "Look", settings: [{ ...CHECKBOX, [name]: 1 }] }] },
			`data.items[0].settings[0].${name} is not a known key`,
		);
	}
});

test("parsePack and parsePackData reject an own __proto__ key from JSON", () => {
	const pack = JSON.parse(`{ ${JSON.stringify(HEADER).slice(1, -1)}, "__proto__": { "x": 1 } }`);
	rejects(pack, "__proto__ is not a known key");
	const data = JSON.parse(
		'{ "items": [ { "category": "Look", "settings": [ { "type": "checkbox", "id": "A", "name": "A", "value": true, "__proto__": 1 } ] } ] }',
	);
	rejectsData(data, "data.items[0].settings[0].__proto__ is not a known key");
});

test("parsePackData rejects an inherited setting type name", () => {
	for (const type of ["constructor", "toString", "__proto__"]) {
		rejectsData(
			{ items: [{ category: "Look", settings: [{ type, id: "A", name: "A" }] }] },
			"data.items[0].settings[0].type must be one of",
		);
	}
});

test("parsePack accepts keepVariables made of CSS variable names", () => {
	expect(parsePack({ ...CODE_PACK, keepVariables: ["--accent"] }).keepVariables).toEqual(["--accent"]);
});

test("parsePack rejects keepVariables entries that are not CSS variable names", () => {
	rejects({ ...CODE_PACK, keepVariables: ["accent"] }, "keepVariables[0] must be a CSS variable name");
	rejects({ ...CODE_PACK, keepVariables: "--accent" }, "keepVariables must be an array");
});
