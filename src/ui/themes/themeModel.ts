import type { Category, SettingValue } from "#runtime/settings/types/styleshiftTypes";

// ============================
// Types
// ============================

/** What a card or the preview overlay shows: a save or a store item. */
export type PreviewTheme = {
	themeId?: string;
	themeName: string;
	currentSettings?: Record<string, SettingValue>;
	addOnItems?: Category[];
};

/** The notice after a save is stored from outside data: how many script fields were left out. */
export function removedScriptsMessage(name: string, removed: number): string {
	if (removed === 0) return `"${name}" saved.`;
	return `"${name}" saved. ${removed} script ${removed === 1 ? "field was" : "fields were"} left out.`;
}

export type SwatchPreview = { bgColor: string; bgImg: string };

export type ThemeTab = { id: "installed" | "store"; label: string; icon: string };

// ============================
// Helpers
// ============================

const DEFAULT_SWATCH = "var(--styleshift-theme-0)";

function stringSetting(settings: Record<string, SettingValue>, id: string): string {
	const value = settings[id];
	return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

// ============================
// Main logic
// ============================

/** The neutral card colors of a save, from its main color and background image settings. */
export function getSwatchPreview(settings: Record<string, SettingValue>): SwatchPreview {
	let bgColor =
		stringSetting(settings, "MainThemeColor") || stringSetting(settings, "MainThemeColorC") || DEFAULT_SWATCH;
	if (bgColor.startsWith("#") && bgColor.length > 7) bgColor = bgColor.slice(0, 7);
	const usesImage = settings["EnableBackground"] === true && settings["BackgroundMode"] === "Image";
	const bgImg = usesImage ? stringSetting(settings, "BackgroundImageUrl") : "";
	return { bgColor, bgImg };
}

/** The tabs of the Theme Manager. Without a theme source there is no store tab. */
export function themeTabs(hasStore: boolean): ThemeTab[] {
	const installed: ThemeTab = { id: "installed", label: "Themes", icon: "folder_open" };
	if (!hasStore) return [installed];
	return [installed, { id: "store", label: "Store", icon: "storefront" }];
}
