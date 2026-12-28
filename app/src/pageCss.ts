import type { SettingValue } from "#index";

export const DEFAULT_ZOOM = 100;

// At their defaults both return no CSS: a fresh install must not change any page.

export function pageZoomCss(value: SettingValue): string {
	const percent = Number(value);
	if (!percent || percent === DEFAULT_ZOOM) return "";
	return `html { zoom: ${percent / 100}; }`;
}

export function pageFontCss(value: SettingValue): string {
	const font = String(value ?? "").trim();
	return font ? `html { font-family: ${font} !important; }` : "";
}
