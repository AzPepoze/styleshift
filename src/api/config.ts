import type { StyleShiftConfig } from "./types";

// ============================
// Config
// ============================

const ID_PATTERN = /^[a-z][a-z0-9-]*$/;

// ============================
// Main logic
// ============================

function assertValidId(id: string): void {
	if (!ID_PATTERN.test(id)) {
		throw new Error(`Invalid project id "${id}". Use lowercase letters, digits and dashes, starting with a letter.`);
	}
}

/** Declares the project's build and browser settings. Returns the config unchanged after checking the id. */
export function defineConfig(config: StyleShiftConfig): StyleShiftConfig {
	assertValidId(config.id);
	return config;
}
