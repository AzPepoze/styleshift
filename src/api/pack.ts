import { ID_PATTERN } from "./config";
import type { Category, SeparateCategory, SettingValue } from "../runtime/settings/types/styleshiftTypes";
import type { Theme } from "../runtime/theme/manager";

// ============================
// Config
// ============================

export const PACK_FORMAT = 1;
export const PACK_RUNTIME_GLOBAL = "__styleshiftRuntime";
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const RUNTIME_RANGE = /^\^\d+\.0\.0$/;
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;
const MATCH_PATTERN = /^(\*|https?|wss?|ftp):\/\/(\*|\*\.[^*/]+|[^*/]+)\/.*$/;
const FILE_MATCH_PATTERN = /^file:\/\/\/.*$/;
const ALL_URLS = "<all_urls>";
const DATA_URI = /^data:/;
const RUN_AT_VALUES = ["document_start", "document_idle"] as const;
const SCRIPT_FIELDS = new Set([
	"clickFunction",
	"setupFunction",
	"updateFunction",
	"enableFunction",
	"disableFunction",
	"uiFunction",
]);
const CSS_FIELDS = new Set(["constantCss", "varCss"]);
const FORBIDDEN_IN_PACK = "is not allowed in a pack without code";

// ============================
// Types
// ============================

export type PackItem = Category | SeparateCategory;

export type PackData = {
	items: PackItem[];
	defaults?: Record<string, SettingValue>;
	presets?: Theme[];
};

export type StyleShiftPack = {
	format: typeof PACK_FORMAT;
	id: string;
	name: string;
	version: string;
	runtime: string;
	matches: string[];
	runAt: (typeof RUN_AT_VALUES)[number];
	allFrames: boolean;
	description?: string;
	code?: string;
	css?: string;
	data?: PackData;
	assets?: Record<string, string>;
};

type Rule = (value: unknown, path: string) => void;
type Shape = Record<string, Rule>;

// ============================
// Helpers
// ============================

function where(path: string): string {
	return path === "" ? "pack" : path;
}

function fail(path: string, problem: string): never {
	throw new Error(`${where(path)} ${problem}`);
}

function childPath(path: string, key: string): string {
	return path === "" ? key : `${path}.${key}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function presentKeys(value: Record<string, unknown>): string[] {
	return Object.keys(value).filter((key) => value[key] !== undefined);
}

function byteSize(text: string): number {
	return new TextEncoder().encode(text).length;
}

function assertNotScript(key: string, path: string) {
	if (SCRIPT_FIELDS.has(key)) fail(childPath(path, key), FORBIDDEN_IN_PACK);
}

function assertKnownKey(key: string, shape: Shape, path: string) {
	if (!(key in shape)) fail(childPath(path, key), "is not a known key");
}

function assertCssString(key: string, value: unknown, path: string) {
	if (CSS_FIELDS.has(key) && typeof value !== "string") fail(childPath(path, key), FORBIDDEN_IN_PACK);
}

function checkObjectKeys(value: Record<string, unknown>, shape: Shape, path: string) {
	for (const key of presentKeys(value)) {
		assertNotScript(key, path);
		assertCssString(key, value[key], path);
		assertKnownKey(key, shape, path);
	}
}

function checkRequiredKeys(value: Record<string, unknown>, required: string[], path: string) {
	for (const key of required) {
		if (value[key] === undefined) fail(childPath(path, key), "is required");
	}
}

/** An object with the listed keys only: script fields and unknown keys are rejected, required keys must exist. */
function objectRule(shape: Shape, required: string[] = []): Rule {
	return (value, path) => {
		if (!isPlainObject(value)) fail(path, "must be an object");
		checkObjectKeys(value, shape, path);
		checkRequiredKeys(value, required, path);
		for (const key of presentKeys(value)) shape[key](value[key], childPath(path, key));
	};
}

function arrayRule(itemRule: Rule): Rule {
	return (value, path) => {
		if (!Array.isArray(value)) fail(path, "must be an array");
		value.forEach((item, index) => itemRule(item, `${path}[${index}]`));
	};
}

function recordRule(valueRule: Rule): Rule {
	return (value, path) => {
		if (!isPlainObject(value)) fail(path, "must be an object");
		for (const key of Object.keys(value)) {
			assertNotScript(key, path);
			valueRule(value[key], childPath(path, key));
		}
	};
}

function eitherRule(...rules: Rule[]): Rule {
	return (value, path) => {
		const passes = rules.some((rule) => {
			try {
				rule(value, path);
				return true;
			} catch {
				return false;
			}
		});
		if (!passes) fail(path, "has a value that is not allowed");
	};
}

function literalRule(allowed: readonly unknown[]): Rule {
	return (value, path) => {
		if (!allowed.includes(value))
			fail(path, `must be one of ${allowed.map((item) => JSON.stringify(item)).join(", ")}`);
	};
}

function typedRule(typeName: "string" | "boolean" | "number"): Rule {
	return (value, path) => {
		if (typeof value !== typeName) fail(path, `must be a ${typeName}`);
	};
}

function nonEmptyStringRule(value: unknown, path: string) {
	typedRule("string")(value, path);
	if ((value as string).trim() === "") fail(path, "must not be empty");
}

function idRule(value: unknown, path: string) {
	typedRule("string")(value, path);
	if (!ID_PATTERN.test(value as string))
		fail(path, "must be a valid project id (lowercase letters, digits and dashes)");
}

function semverRule(value: unknown, path: string) {
	typedRule("string")(value, path);
	if (!SEMVER.test(value as string)) fail(path, "must be a semver version like 1.2.3");
}

function runtimeRule(value: unknown, path: string) {
	typedRule("string")(value, path);
	if (!RUNTIME_RANGE.test(value as string)) fail(path, 'must be a range like "^1.0.0"');
}

function matchRule(value: unknown, path: string) {
	typedRule("string")(value, path);
	const text = value as string;
	const valid = text === ALL_URLS || MATCH_PATTERN.test(text) || FILE_MATCH_PATTERN.test(text);
	if (!valid) fail(path, `is not a valid match pattern: ${text}`);
}

function nonEmptyMatchesRule(value: unknown, path: string) {
	arrayRule(matchRule)(value, path);
	if ((value as unknown[]).length === 0) fail(path, "must list at least one match pattern");
}

function fileSizeRule(value: unknown, path: string) {
	typedRule("string")(value, path);
	if (byteSize(value as string) > MAX_FILE_BYTES) fail(path, "is larger than 5 MB");
}

function dataUriRule(value: unknown, path: string) {
	fileSizeRule(value, path);
	if (!DATA_URI.test(value as string)) fail(path, "must be a data: URI");
}

function jsonValueRule(value: unknown, path: string) {
	if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return;
	if (Array.isArray(value)) return arrayRule(jsonValueRule)(value, path);
	if (isPlainObject(value)) return recordRule(jsonValueRule)(value, path);
	fail(path, "must be a JSON value");
}

function primitiveRule(value: unknown, path: string) {
	eitherRule(typedRule("string"), typedRule("number"), typedRule("boolean"))(value, path);
}

// ============================
// Schemas
// ============================

const ALIGN_RULE = literalRule(["left", "center", "right"]);
const COMMON_SHAPE: Shape = { id: typedRule("string"), editable: typedRule("boolean") };
const LABELED_SHAPE: Shape = { ...COMMON_SHAPE, name: typedRule("string"), description: typedRule("string") };
const STYLED_SHAPE: Shape = { align: ALIGN_RULE, color: typedRule("string"), fontSize: typedRule("number") };
const CSS_SHAPE: Shape = { constantCss: typedRule("string") };
const VALUE_SHAPE: Shape = { value: typedRule("string") };
const BASE_SETTING_SHAPE: Shape = {
	hoverPreview: eitherRule(
		literalRule([false]),
		objectRule({ selectors: arrayRule(typedRule("string")) }, ["selectors"]),
	),
	lock: objectRule({ condition: typedRule("boolean"), message: typedRule("string") }, ["condition"]),
	require: recordRule(jsonValueRule),
	hideWhenUnmet: typedRule("boolean"),
	quickCustomize: objectRule(
		{
			selector: typedRule("string"),
			mode: literalRule(["basic", "advanced"]),
			metadata: objectRule(
				{ basicStyles: recordRule(typedRule("string")), enabledStyles: recordRule(typedRule("boolean")) },
				["basicStyles", "enabledStyles"],
			),
		},
		["selector", "mode", "metadata"],
	),
};

const OPTION_RULE = objectRule(
	{ label: typedRule("string"), value: typedRule("string"), enableCss: typedRule("string") },
	["label", "value"],
);

/** Each setting type: its own keys, the keys it requires, and the shared base keys. */
const SETTING_SCHEMAS: Record<string, { shape: Shape; required: string[] }> = {
	text: { shape: { ...COMMON_SHAPE, ...STYLED_SHAPE, html: typedRule("string") }, required: ["html"] },
	subText: { shape: { ...COMMON_SHAPE, ...STYLED_SHAPE, text: typedRule("string") }, required: ["text"] },
	button: {
		shape: {
			...LABELED_SHAPE,
			...STYLED_SHAPE,
			icon: typedRule("string"),
			iconSize: typedRule("number"),
			iconScale: typedRule("number"),
		},
		required: ["name"],
	},
	checkbox: {
		shape: {
			...LABELED_SHAPE,
			...CSS_SHAPE,
			value: typedRule("boolean"),
			enableCss: typedRule("string"),
			disableCss: typedRule("string"),
		},
		required: ["id", "name", "value"],
	},
	numberSlide: {
		shape: {
			...LABELED_SHAPE,
			min: typedRule("number"),
			max: typedRule("number"),
			step: typedRule("number"),
			value: typedRule("number"),
			unit: typedRule("string"),
			varCss: typedRule("string"),
			...CSS_SHAPE,
		},
		required: ["id", "name", "value"],
	},
	dropdown: {
		shape: { ...LABELED_SHAPE, ...CSS_SHAPE, value: typedRule("string"), options: arrayRule(OPTION_RULE) },
		required: ["id", "name", "value", "options"],
	},
	color: {
		shape: {
			...LABELED_SHAPE,
			...VALUE_SHAPE,
			showAlphaSlider: typedRule("boolean"),
			varCss: typedRule("string"),
			...CSS_SHAPE,
		},
		required: ["id", "name", "value"],
	},
	textInput: { shape: { ...LABELED_SHAPE, ...VALUE_SHAPE }, required: ["id", "name", "value"] },
	imageInput: {
		shape: { ...LABELED_SHAPE, ...VALUE_SHAPE, maxFileSize: typedRule("number") },
		required: ["id", "name", "value", "maxFileSize"],
	},
	previewImage: {
		shape: {
			...COMMON_SHAPE,
			title: typedRule("string"),
			preset: literalRule(["default", "topbar", "banner", "card", "avatar"]),
			settingIds: objectRule(
				Object.fromEntries(
					["url", "size", "positionX", "positionY", "cropTop", "cropBottom", "cropLeft", "cropRight", "flip"].map(
						(key) => [key, typedRule("string")],
					),
				),
			),
		},
		required: ["id"],
	},
	custom: {
		shape: {
			...LABELED_SHAPE,
			...CSS_SHAPE,
			value: jsonValueRule,
			transparent: typedRule("boolean"),
			preview: typedRule("boolean"),
		},
		required: ["id"],
	},
	combineSetting: {
		shape: { ...LABELED_SHAPE, settingIds: arrayRule(typedRule("string")) },
		required: ["settingIds"],
	},
	conditionSetting: {
		shape: {
			...LABELED_SHAPE,
			condition: recordRule(jsonValueRule),
			enableCss: typedRule("string"),
			disableCss: typedRule("string"),
		},
		required: ["condition"],
	},
	keyboardShortcuts: { shape: { ...LABELED_SHAPE }, required: [] },
	group: {
		shape: { ...COMMON_SHAPE, text: typedRule("string"), leftSeparator: typedRule("boolean") },
		required: ["text"],
	},
	selectorInput: { shape: { ...LABELED_SHAPE, value: typedRule("string") }, required: ["id", "name", "value"] },
};

function settingRule(value: unknown, path: string) {
	if (!isPlainObject(value)) fail(path, "must be an object");
	const typeName = value.type;
	const schema = typeof typeName === "string" ? SETTING_SCHEMAS[typeName] : undefined;
	if (!schema) fail(childPath(path, "type"), `must be one of ${Object.keys(SETTING_SCHEMAS).join(", ")}`);
	const shape = { type: literalRule([typeName]), ...schema.shape, ...BASE_SETTING_SHAPE };
	objectRule(shape, ["type", ...schema.required])(value, path);
}

const CATEGORY_NAME_RULE = eitherRule(
	typedRule("string"),
	objectRule({ icon: typedRule("string"), label: typedRule("string") }, ["icon", "label"]),
);

const CATEGORY_RULE = objectRule(
	{
		category: CATEGORY_NAME_RULE,
		rainbow: typedRule("boolean"),
		layout: literalRule(["list", "grid"]),
		selector: typedRule("string"),
		editable: typedRule("boolean"),
		settings: arrayRule(settingRule),
		highlightColor: typedRule("string"),
	},
	["category", "settings"],
);

const SEPARATOR_RULE = objectRule({ isHeader: typedRule("boolean"), label: typedRule("string") }, [
	"isHeader",
	"label",
]);

function itemRule(value: unknown, path: string) {
	if (isPlainObject(value) && "isHeader" in value) return SEPARATOR_RULE(value, path);
	return CATEGORY_RULE(value, path);
}

const PRESET_RULE = objectRule(
	{
		themeId: typedRule("string"),
		themeName: typedRule("string"),
		ownerId: typedRule("string"),
		currentSettings: recordRule(primitiveRule),
		addOnItems: arrayRule(itemRule),
		images: arrayRule(typedRule("string")),
		coverImage: typedRule("string"),
		downloads: typedRule("number"),
		rating: eitherRule(typedRule("number"), literalRule([null])),
		ratingCount: typedRule("number"),
	},
	["themeId", "themeName"],
);

const DATA_RULE = objectRule(
	{ items: arrayRule(itemRule), defaults: recordRule(jsonValueRule), presets: arrayRule(PRESET_RULE) },
	["items"],
);

const ASSETS_RULE = recordRule(dataUriRule);

const PACK_RULE = objectRule(
	{
		format: literalRule([PACK_FORMAT]),
		id: idRule,
		name: nonEmptyStringRule,
		version: semverRule,
		runtime: runtimeRule,
		matches: nonEmptyMatchesRule,
		runAt: literalRule(RUN_AT_VALUES),
		allFrames: typedRule("boolean"),
		description: typedRule("string"),
		code: fileSizeRule,
		css: fileSizeRule,
		data: DATA_RULE,
		assets: ASSETS_RULE,
	},
	["format", "id", "name", "version", "runtime", "matches", "runAt", "allFrames"],
);

// ============================
// Main logic
// ============================

function assertOneSource(value: Record<string, unknown>) {
	const sources = ["code", "data"].filter((key) => value[key] !== undefined);
	if (sources.length !== 1) fail("", "must have exactly one of code or data");
}

/** Checks a pack's project data (items, defaults, presets). Throws an error naming the failing path. */
export function parsePackData(value: unknown, path = "data"): PackData {
	DATA_RULE(value, path);
	return value as PackData;
}

/** Checks an unknown value against the pack format. Throws an error naming the failing path. */
export function parsePack(value: unknown): StyleShiftPack {
	PACK_RULE(value, "");
	assertOneSource(value as Record<string, unknown>);
	return value as StyleShiftPack;
}
