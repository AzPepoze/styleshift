import type { StyleShiftPack } from "../../api/pack";
import type { Finding } from "../types";
import { checkCode } from "./code";
import { checkCss, checkDataCss } from "./css";
import { finding } from "./shared";

// ============================
// Config
// ============================

const ALL_URLS = "<all_urls>";
const MATCH_PARTS = /^(\*|[a-z]+):\/\/([^/]*)(\/.*)$/;

// ============================
// Types
// ============================

export type MatchParts = { scheme: string; host: string; path: string };

// ============================
// Main logic
// ============================

export function parseMatchPattern(pattern: string): MatchParts | undefined {
	const match = MATCH_PARTS.exec(pattern);
	if (match === null) return undefined;
	return { scheme: match[1], host: match[2], path: match[3] };
}

function isAllSites(pattern: string): boolean {
	if (pattern === ALL_URLS) return true;
	const parts = parseMatchPattern(pattern);
	return parts !== undefined && parts.host === "*";
}

function checkMatches(matches: string[]): Finding[] {
	return matches.some(isAllSites) ? [finding("all-sites", "code")] : [];
}

/** Every finding a pack's code, css, data and match patterns can give. */
export function checkPack(pack: StyleShiftPack): Finding[] {
	const findings: Finding[] = [];
	if (pack.code !== undefined) findings.push(...checkCode(pack.code));
	if (pack.css !== undefined) findings.push(...checkCss(pack.css));
	if (pack.data !== undefined) findings.push(...checkDataCss(pack.data));
	findings.push(...checkMatches(pack.matches));
	return findings;
}

/** Findings in after whose rule and place are not in before. Line numbers do not count. */
export function newFindings(before: Finding[], after: Finding[]): Finding[] {
	const known = new Set(before.map(findingKey));
	return after.filter((item) => !known.has(findingKey(item)));
}

function findingKey(item: Finding): string {
	return `${item.rule}\n${item.where}`;
}
