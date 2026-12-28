import type { StyleShiftPack } from "../../api/pack";
import type { Finding } from "../types";
import { checkCode } from "./code";
import { checkCss, checkDataCss } from "./css";
import { addressHosts, finding, stringsOf } from "./shared";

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

function checkDataAddresses(data: StyleShiftPack["data"]): Finding[] {
	return stringsOf(data).flatMap((text) =>
		addressHosts(text).map((host) => finding("address", "data", undefined, host)),
	);
}

function checkData(data: NonNullable<StyleShiftPack["data"]>): Finding[] {
	return [...checkDataCss(data), ...checkDataAddresses(data)];
}

/** Keeps the first finding for each API or host, so one kind of access is one finding. */
function onePerDetail(findings: Finding[]): Finding[] {
	const seen = new Set<string>();
	return findings.filter((item) => {
		if (item.detail === undefined) return true;
		const key = `${item.rule}\n${item.detail}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/** Every finding a pack's code, css, data and match patterns can give. */
export function checkPack(pack: StyleShiftPack): Finding[] {
	const findings: Finding[] = [];
	if (pack.code !== undefined) findings.push(...checkCode(pack.code));
	if (pack.css !== undefined) findings.push(...checkCss(pack.css));
	if (pack.data !== undefined) findings.push(...checkData(pack.data));
	findings.push(...checkMatches(pack.matches));
	return onePerDetail(findings);
}

/** Findings in after whose rule, place and detail are not in before. Line numbers do not count. */
export function newFindings(before: Finding[], after: Finding[]): Finding[] {
	const known = new Set(before.map(findingKey));
	return after.filter((item) => !known.has(findingKey(item)));
}

function findingKey(item: Finding): string {
	return [item.rule, item.where, item.detail ?? ""].join("\n");
}
