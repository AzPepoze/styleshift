// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { createHash } from "node:crypto";
import { expect, test } from "bun:test";
import { PackSourceError, fetchPack, parseRepoRef } from "../../src/manager/source";

const MAX_BYTES = 20 * 1024 * 1024;
const REF = { owner: "alice", name: "starter-pack" };
const API_URL = "https://api.github.com/repos/alice/starter-pack";
const FILE_URL = "https://raw.githubusercontent.com/alice/starter-pack/styleshift-pack/styleshift.pack.json";
const REPO_INFO = JSON.stringify({ id: 4242, owner: { id: 77 } });
const PACK_TEXT = `${JSON.stringify(
	{
		format: 1,
		id: "starter",
		name: "Starter",
		version: "1.0.0",
		runtime: "^1.0.0",
		matches: ["https://example.com/*"],
		runAt: "document_start",
		allFrames: false,
		code: "console.log(1);",
	},
	null,
	"\t",
)}\n`;

function sha256(text) {
	return createHash("sha256").update(text).digest("hex");
}

/** A fetcher that answers only the listed urls and records every call. Any other url is a test failure. */
function routeFetcher(routes) {
	const calls = [];
	const fetcher = async (url, init) => {
		calls.push({ url, init });
		const answer = routes[url];
		if (answer === undefined) throw new Error(`unexpected url ${url}`);
		return answer();
	};
	return { fetcher, calls };
}

function okRoutes(fileText = PACK_TEXT) {
	return { [API_URL]: () => new Response(REPO_INFO), [FILE_URL]: () => new Response(fileText) };
}

async function failureOf(promise) {
	try {
		await promise;
	} catch (error) {
		return error;
	}
	throw new Error("expected a rejection");
}

test("parseRepoRef accepts owner/name and github.com and install links", () => {
	const expected = { owner: "alice", name: "starter-pack" };
	expect(parseRepoRef("alice/starter-pack")).toEqual(expected);
	expect(parseRepoRef("  alice/starter-pack  ")).toEqual(expected);
	expect(parseRepoRef("https://github.com/alice/starter-pack")).toEqual(expected);
	expect(parseRepoRef("https://github.com/alice/starter-pack/")).toEqual(expected);
	expect(parseRepoRef("https://styleshift.example/install?repo=alice/starter-pack")).toEqual(expected);
});

test("parseRepoRef refuses path tricks, other hosts and user parts", () => {
	const hostile = [
		"../x",
		"owner/name/../../x",
		"alice/..",
		"alice/.",
		"-alice/starter-pack",
		"alice--x/starter-pack",
		"alice/starter pack",
		"javascript:alert(1)?repo=alice/starter-pack",
		"http://github.com/alice/starter-pack",
		"https://gitlab.com/alice/starter-pack",
		"https://github.com.evil.com/alice/starter-pack",
		"https://user@github.com/alice/starter-pack",
		"https://github.com/alice/starter-pack/../../x",
		"https://github.com/alice",
		"user@github.com",
		"github.com/alice/starter-pack",
		"",
	];
	for (const text of hostile) expect(parseRepoRef(text)).toBeNull();
});

test("fetchPack reads the ids and the pack, with no credentials", async () => {
	const { fetcher, calls } = routeFetcher(okRoutes());
	const fetched = await fetchPack(REF, fetcher);
	expect(fetched.pack.id).toBe("starter");
	expect(fetched.ownerId).toBe(77);
	expect(fetched.repoId).toBe(4242);
	expect(fetched.text).toBe(PACK_TEXT);
	expect(fetched.sha256).toBe(sha256(PACK_TEXT));
	expect(calls.map((call) => call.url)).toEqual([API_URL, FILE_URL]);
	for (const call of calls) expect(call.init.credentials).toBe("omit");
});

test("fetchPack hashes the exact downloaded bytes, not a re-serialized pack", async () => {
	const spaced = PACK_TEXT.replace("\n", "\n\n\n");
	const { fetcher } = routeFetcher(okRoutes(spaced));
	const fetched = await fetchPack(REF, fetcher);
	expect(fetched.sha256).toBe(sha256(spaced));
	expect(fetched.sha256).not.toBe(sha256(PACK_TEXT));
});

test("fetchPack refuses a repo reference that was not checked, before any request", async () => {
	const { fetcher, calls } = routeFetcher(okRoutes());
	const error = await failureOf(fetchPack({ owner: "../x", name: "starter-pack" }, fetcher));
	expect(error).toBeInstanceOf(PackSourceError);
	expect(error.reason).toBe("invalid");
	expect(calls).toHaveLength(0);
});

test("fetchPack maps 404 to not-found and 403 or 429 to rate-limited", async () => {
	const notFound = routeFetcher({ [API_URL]: () => new Response("", { status: 404 }) });
	expect((await failureOf(fetchPack(REF, notFound.fetcher))).reason).toBe("not-found");

	const forbidden = routeFetcher({ ...okRoutes(), [FILE_URL]: () => new Response("", { status: 403 }) });
	expect((await failureOf(fetchPack(REF, forbidden.fetcher))).reason).toBe("rate-limited");

	const tooMany = routeFetcher({ ...okRoutes(), [FILE_URL]: () => new Response("", { status: 429 }) });
	expect((await failureOf(fetchPack(REF, tooMany.fetcher))).reason).toBe("rate-limited");

	const missingBranch = routeFetcher({ ...okRoutes(), [FILE_URL]: () => new Response("", { status: 404 }) });
	expect((await failureOf(fetchPack(REF, missingBranch.fetcher))).reason).toBe("not-found");
});

test("fetchPack maps other HTTP errors and a failed request to network", async () => {
	const serverError = routeFetcher({ ...okRoutes(), [FILE_URL]: () => new Response("", { status: 500 }) });
	expect((await failureOf(fetchPack(REF, serverError.fetcher))).reason).toBe("network");

	const offline = routeFetcher({
		[API_URL]: async () => {
			throw new TypeError("offline");
		},
	});
	expect((await failureOf(fetchPack(REF, offline.fetcher))).reason).toBe("network");
});

test("fetchPack reports invalid for bad JSON, bad UTF-8, a bad pack and bad repo info", async () => {
	const notJson = routeFetcher({ ...okRoutes(), [FILE_URL]: () => new Response("{") });
	expect((await failureOf(fetchPack(REF, notJson.fetcher))).reason).toBe("invalid");

	const badUtf8 = routeFetcher({ ...okRoutes(), [FILE_URL]: () => new Response(new Uint8Array([0xff, 0xfe, 0x7b])) });
	expect((await failureOf(fetchPack(REF, badUtf8.fetcher))).reason).toBe("invalid");

	const badPack = routeFetcher({ ...okRoutes(), [FILE_URL]: () => new Response('{"format":1}') });
	const packError = await failureOf(fetchPack(REF, badPack.fetcher));
	expect(packError.reason).toBe("invalid");
	expect(packError.message).toContain("is required");

	const noOwner = routeFetcher({ ...okRoutes(), [API_URL]: () => new Response('{"id":4242}') });
	expect((await failureOf(fetchPack(REF, noOwner.fetcher))).reason).toBe("invalid");
});

test("fetchPack stops reading at the size limit even when Content-Length is small", async () => {
	const chunkBytes = 1024 * 1024;
	let pulls = 0;
	const endless = new ReadableStream({
		pull(controller) {
			pulls += 1;
			controller.enqueue(new Uint8Array(chunkBytes).fill(32));
		},
	});
	const lying = () => new Response(endless, { headers: { "content-length": "10" } });
	const { fetcher } = routeFetcher({ ...okRoutes(), [FILE_URL]: lying });
	const error = await failureOf(fetchPack(REF, fetcher));
	expect(error.reason).toBe("too-large");
	const chunksToLimit = MAX_BYTES / chunkBytes;
	expect(pulls).toBeLessThanOrEqual(chunksToLimit + 2);
});
