import type { PackData } from "../../api/pack";
import type { Finding } from "../types";
import { addressHosts, finding, isRecord, locationAt, LINE_BREAK } from "./shared";

// ============================
// Config
// ============================

const CSS_REMOTE_URL =
	/(?:url\(|@import\s+(?:url\()?)\s*['"]?\s*(?:https?:)?\/\/|image-set\([^)]*['"]\s*(?:https?:)?\/\//i;
const CSS_FIELD_KEYS = ["constantCss", "enableCss", "disableCss"];
const CSS_ESCAPE = /\\([0-9a-fA-F]{1,6})[ \t\n\r\f]?|\\([^\n\r\f0-9a-fA-F])/g;
const MAX_CODE_POINT = 0x10ffff;
const REPLACEMENT_CHARACTER = "\uFFFD";

// ============================
// Helpers
// ============================

function escapeText(_whole: string, hex: string | undefined, char: string | undefined): string {
	if (char !== undefined) return char;
	const code = parseInt(hex ?? "0", 16);
	return code === 0 || code > MAX_CODE_POINT ? REPLACEMENT_CHARACTER : String.fromCodePoint(code);
}

/** The css with its escapes read, so \75rl( is seen as url(. */
function unescapeCss(css: string): string {
	return css.replace(CSS_ESCAPE, escapeText);
}

function lineOfIndex(text: string, index: number): number {
	return text.slice(0, index).split(LINE_BREAK).length;
}

// ============================
// Main logic
// ============================

export function checkCss(css: string): Finding[] {
	const text = unescapeCss(css);
	const findings: Finding[] = [];
	const match = CSS_REMOTE_URL.exec(text);
	if (match !== null) {
		findings.push(finding("css-url", "css", locationAt(lineOfIndex(text, match.index), text.split(LINE_BREAK))));
	}
	for (const host of addressHosts(text)) findings.push(finding("address", "css", undefined, host));
	return findings;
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
	const remote = cssFieldsOf(data).some((css) => CSS_REMOTE_URL.test(unescapeCss(css)));
	return remote ? [finding("css-url", "data")] : [];
}
