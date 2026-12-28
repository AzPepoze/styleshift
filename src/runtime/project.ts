import type { ExtensionDefinition } from "../api/types";

// ============================
// State
// ============================

let activeDefinition: ExtensionDefinition | null = null;

// ============================
// Main logic
// ============================

/** Stores the project definition. Called once by defineExtension(). */
export function setProject(definition: ExtensionDefinition): void {
	activeDefinition = definition;
}

/** Returns the project definition. Throws if defineExtension() has not run yet. */
export function getProject(): ExtensionDefinition {
	if (activeDefinition == null) {
		throw new Error("No project is defined. Call defineExtension() in the project entry before using StyleShift.");
	}
	return activeDefinition;
}
