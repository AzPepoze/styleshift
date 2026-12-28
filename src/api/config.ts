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

/** Declares the project's build and browser settings. Returns the config unchanged after checking the id and the source. */
export function defineConfig(config: StyleShiftConfig): StyleShiftConfig {
	assertValidId(config.id);
	assertOneSource(config);
	assertKeepVariables(config);
	return config;
}
