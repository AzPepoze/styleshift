import type { StyleShiftConfig } from "./types";

// ============================
// Config
// ============================

export const ID_PATTERN = /^[a-z][a-z0-9-]*$/;

// ============================
// Main logic
// ============================

function assertValidId(id: string): void {
	if (!ID_PATTERN.test(id)) {
		throw new Error(`Invalid project id "${id}". Use lowercase letters, digits and dashes, starting with a letter.`);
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
	return config;
}
