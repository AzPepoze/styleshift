import { checkPack, newFindings, parseMatchPattern } from "./check";
import type { FetchedPack, InstalledPack, UpdateReason } from "./types";

// ============================
// Config
// ============================

const ALL_URLS = "<all_urls>";
const ANY_SCHEME = "*";
const WEB_SCHEMES = ["http", "https"];
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const NUMERIC_IDENTIFIER = /^\d+$/;
const CORE_PARTS = 3;

// ============================
// Types
// ============================

type UpdateTest = (installed: InstalledPack, candidate: FetchedPack) => boolean;
type Version = { core: number[]; prerelease: string[] | undefined };

// ============================
// Helpers
// ============================

function schemeCovers(old: string, next: string): boolean {
	if (old === next) return true;
	return old === ANY_SCHEME && WEB_SCHEMES.includes(next);
}

/** A host pattern covers another when it is the same host, or *.x covers x and every subdomain of x. */
function hostCovers(old: string, next: string): boolean {
	if (old === ANY_SCHEME) return true;
	if (!old.startsWith("*.")) return old === next;
	const domain = old.slice(2);
	return next === domain || next.endsWith(`.${domain}`);
}

/** A path ending in * covers every path that starts with the text before the star. */
function pathCovers(old: string, next: string): boolean {
	if (old === next) return true;
	if (!old.endsWith("*")) return false;
	const prefix = old.slice(0, -1);
	return !prefix.includes("*") && next.startsWith(prefix);
}

function allUrlsCovers(next: string): boolean {
	const parts = parseMatchPattern(next);
	return parts !== undefined && (parts.scheme === ANY_SCHEME || WEB_SCHEMES.includes(parts.scheme));
}

/** True when every URL the new pattern matches is also matched by the old one. Unsure means false. */
export function patternCovers(old: string, next: string): boolean {
	if (old === next) return true;
	if (old === ALL_URLS) return allUrlsCovers(next);
	const oldParts = parseMatchPattern(old);
	const nextParts = parseMatchPattern(next);
	if (oldParts === undefined || nextParts === undefined) return false;
	return (
		schemeCovers(oldParts.scheme, nextParts.scheme) &&
		hostCovers(oldParts.host, nextParts.host) &&
		pathCovers(oldParts.path, nextParts.path)
	);
}

function addsSites(installed: InstalledPack, candidate: FetchedPack): boolean {
	return candidate.pack.matches.some((next) => !installed.pack.matches.some((old) => patternCovers(old, next)));
}

function turnsOnAllFrames(installed: InstalledPack, candidate: FetchedPack): boolean {
	return !installed.pack.allFrames && candidate.pack.allFrames;
}

function startsCode(installed: InstalledPack, candidate: FetchedPack): boolean {
	return installed.pack.code === undefined && candidate.pack.code !== undefined;
}

function ownerChanged(installed: InstalledPack, candidate: FetchedPack): boolean {
	return installed.ownerId !== candidate.ownerId || installed.repoId !== candidate.repoId;
}

function addsFinding(installed: InstalledPack, candidate: FetchedPack): boolean {
	const added = newFindings(checkPack(installed.pack), checkPack(candidate.pack));
	return added.some((item) => item.severity !== "info" || item.rule === "address");
}

function parseVersion(text: string): Version {
	const match = VERSION_PATTERN.exec(text);
	if (match === null) throw new Error(`Not a semver version: ${text}`);
	const prerelease = match[4]?.split(".");
	return { core: [Number(match[1]), Number(match[2]), Number(match[3])], prerelease };
}

function compareValues(a: string | number | bigint, b: string | number | bigint): number {
	if (a < b) return -1;
	if (a > b) return 1;
	return 0;
}

function compareCore(a: number[], b: number[]): number {
	for (let index = 0; index < CORE_PARTS; index += 1) {
		const diff = compareValues(a[index], b[index]);
		if (diff !== 0) return diff;
	}
	return 0;
}

/** Numbers compare as numbers and sort before text; text compares by character. */
function compareIdentifier(a: string, b: string): number {
	const aNumeric = NUMERIC_IDENTIFIER.test(a);
	const bNumeric = NUMERIC_IDENTIFIER.test(b);
	if (aNumeric && bNumeric) return compareValues(BigInt(a), BigInt(b));
	if (aNumeric) return -1;
	if (bNumeric) return 1;
	return compareValues(a, b);
}

/** A release is newer than its own prerelease. Between prereleases, the longer list wins when the shorter is a prefix. */
function comparePrerelease(a: string[] | undefined, b: string[] | undefined): number {
	if (a === undefined && b === undefined) return 0;
	if (a === undefined) return 1;
	if (b === undefined) return -1;
	const length = Math.max(a.length, b.length);
	for (let index = 0; index < length; index += 1) {
		if (index >= a.length) return -1;
		if (index >= b.length) return 1;
		const diff = compareIdentifier(a[index], b[index]);
		if (diff !== 0) return diff;
	}
	return 0;
}

function compareVersions(a: Version, b: Version): number {
	const core = compareCore(a.core, b.core);
	return core !== 0 ? core : comparePrerelease(a.prerelease, b.prerelease);
}

const UPDATE_TESTS: Array<{ reason: UpdateReason; holds: UpdateTest }> = [
	{
		reason: "more-sites",
		holds: (installed, candidate) => addsSites(installed, candidate) || turnsOnAllFrames(installed, candidate),
	},
	{ reason: "starts-code", holds: startsCode },
	{ reason: "owner-changed", holds: ownerChanged },
	{ reason: "new-finding", holds: addsFinding },
];

// ============================
// Main logic
// ============================

/** The reasons a candidate needs the user's approval. An empty list means it may update by itself. */
export function updateReasons(installed: InstalledPack, candidate: FetchedPack): UpdateReason[] {
	return UPDATE_TESTS.filter((test) => test.holds(installed, candidate)).map((test) => test.reason);
}

/** True when version a is newer than version b, using semver precedence. */
export function isNewer(a: string, b: string): boolean {
	return compareVersions(parseVersion(a), parseVersion(b)) > 0;
}
