import type { ThemeSource } from "../../api/types";
import { getProject } from "../project";
import { createDefaultThemeSource } from "./defaultSource";

// ============================
// Main logic
// ============================

/** The one place the theme UI reads its source: the project's own, else the store default, else null (no store). */
export function getThemeSource(): ThemeSource | null {
	return getProject().themeSource ?? createDefaultThemeSource();
}
