// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { isNewer, patternCovers, updateReasons } from "../../src/manager/updates";

const HEADER = {
	format: 1,
	id: "starter",
	name: "Starter",
	version: "1.0.0",
	runtime: "^1.0.0",
	matches: ["https://example.com/*"],
	runAt: "document_start",
	allFrames: false,
};
const CODE_PACK = { ...HEADER, code: "1;" };
const DATA_PACK = { ...HEADER, data: { items: [{ category: "Look", settings: [] }] } };

function installedWith(pack, overrides = {}) {
	return {
		id: "starter",
		repo: "alice/starter-pack",
		ownerId: 77,
		repoId: 4242,
		sha256: "a",
		pack,
		enabled: true,
		token: "t",
		installedAt: 1,
		checkedAt: 1,
		...overrides,
	};
}

function candidateWith(pack, overrides = {}) {
	return { pack, sha256: "b", ownerId: 77, repoId: 4242, text: "", ...overrides };
}

function reasonsFor(installedPack, candidatePack, candidateOverrides = {}) {
	return updateReasons(installedWith(installedPack), candidateWith(candidatePack, candidateOverrides));
}

test("patternCovers: a wildcard subdomain covers the sites under it", () => {
	expect(patternCovers("*://*.a.com/*", "https://b.a.com/x/*")).toBe(true);
	expect(patternCovers("*://*.a.com/*", "https://a.com/*")).toBe(true);
	expect(patternCovers("https://*.a.com/*", "https://b.a.com/x/*")).toBe(true);
});

test("patternCovers: a narrower pattern never covers a wider one", () => {
	expect(patternCovers("https://b.a.com/x/*", "*://*.a.com/*")).toBe(false);
	expect(patternCovers("https://*.a.com/*", "*://*.a.com/*")).toBe(false);
	expect(patternCovers("https://a.com/*", "https://*.a.com/*")).toBe(false);
	expect(patternCovers("https://a.com/x/*", "https://a.com/*")).toBe(false);
	expect(patternCovers("https://a.com/*", "https://b.a.com/*")).toBe(false);
});

test("patternCovers: paths, schemes and special patterns", () => {
	expect(patternCovers("https://a.com/*", "https://a.com/x/*")).toBe(true);
	expect(patternCovers("https://a.com/*", "https://a.com/x*")).toBe(true);
	expect(patternCovers("https://a.com/x/*", "https://a.com/x*")).toBe(false);
	expect(patternCovers("*://*/*", "http://x.org/a")).toBe(true);
	expect(patternCovers("*://*/*", "ws://x.org/a")).toBe(false);
	expect(patternCovers("*://a.com/*", "https://a.com.evil.com/*")).toBe(false);
	expect(patternCovers("<all_urls>", "https://x.org/*")).toBe(true);
	expect(patternCovers("<all_urls>", "file:///*")).toBe(false);
	expect(patternCovers("https://example.com/*", "<all_urls>")).toBe(false);
	expect(patternCovers("https://a.com/*", "https://a.com/*")).toBe(true);
});

test("updateReasons is empty for the same pack", () => {
	expect(reasonsFor(CODE_PACK, CODE_PACK)).toEqual([]);
});

test("updateReasons: a new site not covered by an old pattern is more-sites", () => {
	expect(reasonsFor(CODE_PACK, { ...CODE_PACK, matches: ["https://example.com/*", "https://other.org/*"] })).toEqual([
		"more-sites",
	]);
});

test("updateReasons: a new site covered by an old pattern is not more-sites", () => {
	const old = { ...CODE_PACK, matches: ["*://*.a.com/*"] };
	const next = { ...CODE_PACK, matches: ["https://b.a.com/x/*"] };
	expect(reasonsFor(old, next)).toEqual([]);
});

test("updateReasons: allFrames turning on is more-sites", () => {
	expect(reasonsFor(CODE_PACK, { ...CODE_PACK, allFrames: true })).toEqual(["more-sites"]);
	expect(reasonsFor({ ...CODE_PACK, allFrames: true }, CODE_PACK)).toEqual([]);
});

test("updateReasons: data that becomes code is starts-code", () => {
	expect(reasonsFor(DATA_PACK, CODE_PACK)).toEqual(["starts-code"]);
});

test("updateReasons: a changed owner or repo is owner-changed", () => {
	expect(reasonsFor(CODE_PACK, CODE_PACK, { ownerId: 78 })).toEqual(["owner-changed"]);
	expect(reasonsFor(CODE_PACK, CODE_PACK, { repoId: 9 })).toEqual(["owner-changed"]);
});

test("updateReasons: a new warning or danger is new-finding", () => {
	expect(reasonsFor({ ...CODE_PACK, code: "1;" }, { ...CODE_PACK, code: 'fetch("/x");' })).toEqual(["new-finding"]);
});

test("updateReasons: an existing kind of finding in a new place is not new", () => {
	expect(reasonsFor({ ...CODE_PACK, code: 'fetch("/a");' }, { ...CODE_PACK, code: 'fetch("/b");' })).toEqual([]);
});

test("updateReasons: contacting a new website is new-finding, a known one is not", () => {
	const before = { ...CODE_PACK, code: 'fetch("https://a.example/one");' };
	expect(reasonsFor(before, { ...CODE_PACK, code: 'fetch("https://a.example/two");' })).toEqual([]);
	expect(reasonsFor(before, { ...CODE_PACK, code: 'fetch("https://b.example/one");' })).toEqual(["new-finding"]);
});

test("updateReasons: a new info finding alone is not new-finding", () => {
	const reasons = reasonsFor(CODE_PACK, { ...CODE_PACK, matches: ["<all_urls>"] });
	expect(reasons).toEqual(["more-sites"]);
});

test("updateReasons lists several reasons in a fixed order", () => {
	const reasons = reasonsFor(DATA_PACK, { ...CODE_PACK, allFrames: true }, { ownerId: 78 });
	expect(reasons).toEqual(["more-sites", "starts-code", "owner-changed"]);
});

test("isNewer compares major, minor and patch numerically", () => {
	expect(isNewer("1.10.0", "1.9.0")).toBe(true);
	expect(isNewer("1.0.1", "1.0.0")).toBe(true);
	expect(isNewer("1.0.0", "1.0.0")).toBe(false);
	expect(isNewer("1.0.0", "1.0.1")).toBe(false);
	expect(isNewer("2.0.0-alpha", "1.9.9")).toBe(true);
});

test("isNewer uses semver prerelease order", () => {
	expect(isNewer("1.0.0", "1.0.0-alpha")).toBe(true);
	expect(isNewer("1.0.0-alpha", "1.0.0")).toBe(false);
	expect(isNewer("1.0.0-alpha.1", "1.0.0-alpha")).toBe(true);
	expect(isNewer("1.0.0-alpha", "1.0.0-alpha.1")).toBe(false);
	expect(isNewer("1.0.0-alpha.beta", "1.0.0-alpha.1")).toBe(true);
	expect(isNewer("1.0.0-beta.11", "1.0.0-beta.2")).toBe(true);
	expect(isNewer("1.0.0-rc.1", "1.0.0-beta.11")).toBe(true);
});

test("isNewer ignores build metadata and refuses text that is not a version", () => {
	expect(isNewer("1.0.0+build.2", "1.0.0")).toBe(false);
	expect(() => isNewer("1.2", "1.0.0")).toThrow("Not a semver version");
});
