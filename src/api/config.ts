import type { Category, SeparateCategory } from "../runtime/settings/types/styleshiftTypes";
import type { StyleShiftConfig } from "./types";

// ============================
// Config
// ============================

export const ID_PATTERN = /^[a-z][a-z0-9-]*$/;
export const CSS_VARIABLE_PATTERN = /^--[A-Za-z0-9_-]+$/;

/** The start of every default and explicit CSS variable name of a project: `--<project id>-`. */
export function projectVariablePrefix(id: string): string {
	return `--${id}-`;
}

// ============================
// Main logic
// ============================

function assertValidId(id: string): void {
	if (!ID_PATTERN.test(id)) {
		throw new Error(`Invalid project id "${id}". Use lowercase letters, digits and dashes, starting with a letter.`);
	}
}

function assertKeepVariables(config: StyleShiftConfig): void {
	const keep = config.keepVariables;
	if (keep === undefined) return;
	const valid = Array.isArray(keep) && keep.every((name) => CSS_VARIABLE_PATTERN.test(name));
	if (!valid) {
		throw new Error(`Config "${config.id}" keepVariables must list CSS variable names like "--accent".`);
	}
}

function assertOneSource(config: StyleShiftConfig): void {
	const sourceCount = [config.entry, config.data].filter((source) => source !== undefined).length;
	if (sourceCount !== 1) {
		throw new Error(`Config "${config.id}" needs exactly one of "entry" or "data".`);
	}
}

type NamedSetting = { id?: string; name?: string; varCss?: string };
export type WrongVariableName = { settingId: string; name: string; varCss: string; rightName: string };

function namedSettings(items: (Category | SeparateCategory)[]): NamedSetting[] {
	const settings: NamedSetting[] = [];
	for (const item of items) {
		if ("settings" in item) settings.push(...item.settings);
	}
	return settings;
}

/** The settings whose explicit varCss does not start with the project prefix and is not kept, with the default name to use instead. */
export function findWrongVariableNames(
	id: string,
	items: (Category | SeparateCategory)[],
	keepVariables: string[] = [],
): WrongVariableName[] {
	const prefix = projectVariablePrefix(id);
	const wrong = namedSettings(items).filter(
		(setting) =>
			setting.varCss !== undefined && !setting.varCss.startsWith(prefix) && !keepVariables.includes(setting.varCss),
	);
	return wrong.map((setting) => {
		const settingId = setting.id ?? "";
		return {
			settingId,
			name: setting.name ?? settingId,
			varCss: setting.varCss ?? "",
			rightName: `${prefix}${settingId}`,
		};
	});
}

export function formatWrongVariableName(id: string, wrong: WrongVariableName): string {
	return `The setting "${wrong.name}" uses the CSS variable "${wrong.varCss}". Start it with "${projectVariablePrefix(id)}", or add it to keepVariables in styleshift.config.ts.`;
}

/** Throws one line per wrong variable name, so every problem shows at once. */
export function assertVariableNames(
	id: string,
	items: (Category | SeparateCategory)[],
	keepVariables: string[] = [],
): void {
	const wrong = findWrongVariableNames(id, items, keepVariables);
	if (wrong.length > 0) throw new Error(wrong.map((entry) => formatWrongVariableName(id, entry)).join("\n"));
}

/** Declares the project's build and browser settings. Returns the config unchanged after checking the id and the source. */
export function defineConfig(config: StyleShiftConfig): StyleShiftConfig {
	assertValidId(config.id);
	assertOneSource(config);
	assertKeepVariables(config);
	return config;
}
