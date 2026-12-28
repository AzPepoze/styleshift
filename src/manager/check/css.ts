import type { PackData } from "../../api/pack";
import type { Finding } from "../types";
import { finding, isRecord, locationAt, LINE_BREAK } from "./shared";

// ============================
// Config
// ============================

const CSS_REMOTE_URL = /(?:url\(|@import\s+(?:url\()?)\s*['"]?\s*(?:https?:)?\/\//i;
const CSS_FIELD_KEYS = ["constantCss", "enableCss", "disableCss"];

// ============================
// Helpers
// ============================

function lineOfIndex(text: string, index: number): number {
	return text.slice(0, index).split(LINE_BREAK).length;
}

// ============================
// Main logic
// ============================

export function checkCss(css: string): Finding[] {
	const match = CSS_REMOTE_URL.exec(css);
	if (match === null) return [];
	const lines = css.split(LINE_BREAK);
	return [finding("css-url", "css", locationAt(lineOfIndex(css, match.index), lines))];
}

/** Every CSS string in the data: the constantCss, enableCss and disableCss fields, at any depth. */
export function cssFieldsOf(value: unknown): string[] {
	if (Array.isArray(value)) return value.flatMap(cssFieldsOf);
	if (!isRecord(value)) return [];
	return Object.entries(value).flatMap(([key, child]) => {
		if (CSS_FIELD_KEYS.includes(key) && typeof child === "string") return [child];
		return cssFieldsOf(child);
	});
}

export function checkDataCss(data: PackData): Finding[] {
	const remote = cssFieldsOf(data).some((css) => CSS_REMOTE_URL.test(css));
	return remote ? [finding("css-url", "data")] : [];
}
