import type { SettingCssCallback, SettingValue } from "../types/styleshiftTypes";

/** The CSS a setting adds for its value: fixed text, or built by a function that gets the value. */
export function resolveConstantCss(css: string | SettingCssCallback | undefined, value: SettingValue): string {
	if (typeof css === "function") return css(value) || "";
	return css || "";
}
