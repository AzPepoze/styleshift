import type { ThemeSource } from "../../api/types";
import { hasStore, storeOrigins, storeThemeUrl } from "./config";
import { openThemeStore, openThemeSubmitPage } from "./storeIntegration";

// ============================
// Helpers
// ============================

/** Loaded on demand: the manager pulls in the theme UI, which a project without a store never needs. */
async function fetchStoreTheme(themeId: string): Promise<unknown> {
	const { fetchThemeFromApi } = await import("./manager");
	return fetchThemeFromApi(themeId);
}

// ============================
// Main logic
// ============================

/** The theme source built from the build-time store config. Null when the project has no store. */
export function createDefaultThemeSource(): ThemeSource | null {
	if (!hasStore()) return null;
	return {
		origins: storeOrigins(),
		previewUrl: storeThemeUrl,
		fetchTheme: fetchStoreTheme,
		openStore: openThemeStore,
		openSubmit: openThemeSubmitPage,
	};
}
