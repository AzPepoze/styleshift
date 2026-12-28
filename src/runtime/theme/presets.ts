import type { Theme } from "./manager";
import { getProject } from "../project";

/** Presets the project ships with. Read lazily, so the project can call defineExtension() first. */
export function getPresetThemes(): Theme[] {
	return getProject().presets ?? [];
}

/** Adds the bundled presets the saved list does not have yet. */
export function mergeBundledPresets(savedThemes: unknown): Theme[] {
	const themes: Theme[] = Array.isArray(savedThemes) ? savedThemes : [];
	const savedIds = new Set(themes.map((theme) => theme.themeId));
	return [...themes, ...getPresetThemes().filter((preset) => !savedIds.has(preset.themeId))];
}

/**
 * Replaces the saved copies of bundled presets with the current data.
 * User themes and presets the user deleted stay untouched.
 */
export function refreshBundledPresetList(savedThemes: unknown): Theme[] {
	const themes: Theme[] = Array.isArray(savedThemes) ? savedThemes : [];
	const presets = new Map(getPresetThemes().map((preset) => [preset.themeId, preset]));
	return themes.map((theme) => presets.get(theme.themeId) ?? theme);
}
