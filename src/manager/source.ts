import { parsePack, type StyleShiftPack } from "../api/pack";
import type { FetchedPack, RepoRef } from "./types";

// ============================
// Config
// ============================

const GITHUB_HOST = "github.com";
const GITHUB_API = "https://api.github.com";
const RAW_HOST = "https://raw.githubusercontent.com";
const PACK_BRANCH = "styleshift-pack";
const PACK_FILE = "styleshift.pack.json";
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_PACK_BYTES = 20 * 1024 * 1024;
const OWNER_PATTERN = /^[A-Za-z0-9](?:-?[A-Za-z0-9]){0,38}$/;
const NAME_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const REPO_PARAM = "repo";
const PATH_SEPARATOR = "/";

const MESSAGES = {
	"not-found": "GitHub could not find that repository or its styleshift-pack branch.",
	"rate-limited": "GitHub is limiting requests right now. Try again later.",
	"too-large": "The pack file is larger than 20 MB.",
	invalid: "The file is not a valid StyleShift pack.",
	network: "The pack could not be downloaded from GitHub.",
	"bad-ref": "The repository name is not valid.",
	"not-utf8": "The pack file is not UTF-8 text.",
	"not-json": "The pack file is not JSON.",
	"bad-repo-info": "GitHub returned repository information in an unexpected form.",
} as const;

// ============================
// Types
// ============================

export type PackSourceReason = "not-found" | "rate-limited" | "too-large" | "invalid" | "network";

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

type RepoIds = { ownerId: number; repoId: number };

type Bytes = Uint8Array<ArrayBuffer>;

export class PackSourceError extends Error {
	readonly reason: PackSourceReason;

	constructor(reason: PackSourceReason, message: string) {
		super(message);
		this.name = "PackSourceError";
		this.reason = reason;
	}
}

// ============================
// Helpers
// ============================

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function makeRef(owner: string, name: string): RepoRef | null {
	if (!OWNER_PATTERN.test(owner)) return null;
	if (!NAME_PATTERN.test(name) || name === "." || name === "..") return null;
	return { owner, name };
}

function parseOwnerName(text: string): RepoRef | null {
	const parts = text.split(PATH_SEPARATOR);
	if (parts.length !== 2) return null;
	return makeRef(parts[0], parts[1]);
}

/** A github.com repo page: the path must be exactly /owner/name, with an optional trailing slash. */
function parseGithubPath(pathname: string): RepoRef | null {
	const parts = pathname.replace(/\/$/, "").split(PATH_SEPARATOR);
	if (parts.length !== 3) return null;
	return makeRef(parts[1], parts[2]);
}

/** An https link with no user part: a github.com repo page, or any page with a repo= query (an install link). */
function parseUrlRef(text: string): RepoRef | null {
	let url: URL;
	try {
		url = new URL(text);
	} catch {
		return null;
	}
	if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
	if (url.hostname === GITHUB_HOST) return parseGithubPath(url.pathname);
	return parseOwnerName(url.searchParams.get(REPO_PARAM) ?? "");
}

function checkedRef(ref: RepoRef): RepoRef {
	const checked = makeRef(ref.owner, ref.name);
	if (checked === null) throw new PackSourceError("invalid", MESSAGES["bad-ref"]);
	return checked;
}

function toSourceError(error: unknown): PackSourceError {
	return error instanceof PackSourceError ? error : new PackSourceError("network", MESSAGES.network);
}

function reasonForStatus(status: number): PackSourceReason {
	if (status === 404) return "not-found";
	if (status === 403 || status === 429) return "rate-limited";
	return "network";
}

function throwForStatus(response: Response) {
	if (response.ok) return;
	const reason = reasonForStatus(response.status);
	throw new PackSourceError(reason, MESSAGES[reason]);
}

/** Runs one GET with no credentials and a single deadline that covers the response body too. */
async function requestBody<T>(fetcher: Fetcher, url: string, read: (response: Response) => Promise<T>): Promise<T> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
	try {
		const response = await fetcher(url, { credentials: "omit", signal: controller.signal });
		throwForStatus(response);
		return await read(response);
	} catch (error) {
		throw toSourceError(error);
	} finally {
		clearTimeout(timer);
	}
}

function repoIdsOf(body: unknown): RepoIds {
	if (!isRecord(body) || !isRecord(body.owner)) throw new PackSourceError("invalid", MESSAGES["bad-repo-info"]);
	if (!Number.isSafeInteger(body.id) || !Number.isSafeInteger(body.owner.id)) {
		throw new PackSourceError("invalid", MESSAGES["bad-repo-info"]);
	}
	return { ownerId: body.owner.id as number, repoId: body.id as number };
}

async function readRepoIds(response: Response): Promise<RepoIds> {
	let body: unknown;
	try {
		body = await response.json();
	} catch {
		throw new PackSourceError("invalid", MESSAGES["bad-repo-info"]);
	}
	return repoIdsOf(body);
}

function joinChunks(chunks: Bytes[], total: number): Bytes {
	const joined = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		joined.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return joined;
}

/** Reads the body chunk by chunk and stops at the limit, whatever Content-Length says. */
async function readLimitedBytes(response: Response): Promise<Bytes> {
	if (response.body === null) return new Uint8Array(0);
	const reader = response.body.getReader();
	const chunks: Bytes[] = [];
	let total = 0;
	let next = await reader.read();
	while (!next.done) {
		total += next.value.byteLength;
		if (total > MAX_PACK_BYTES) {
			await reader.cancel();
			throw new PackSourceError("too-large", MESSAGES["too-large"]);
		}
		chunks.push(next.value);
		next = await reader.read();
	}
	return joinChunks(chunks, total);
}

function decodeText(bytes: Bytes): string {
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		throw new PackSourceError("invalid", MESSAGES["not-utf8"]);
	}
}

function parsePackText(text: string): StyleShiftPack {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		throw new PackSourceError("invalid", MESSAGES["not-json"]);
	}
	try {
		return parsePack(value);
	} catch (error) {
		throw new PackSourceError("invalid", `${MESSAGES.invalid} ${messageOf(error)}`);
	}
}

async function sha256Hex(bytes: Bytes): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function repoApiUrl(ref: RepoRef): string {
	return `${GITHUB_API}/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.name)}`;
}

function packFileUrl(ref: RepoRef): string {
	const repoPath = `${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.name)}`;
	return `${RAW_HOST}/${repoPath}/${PACK_BRANCH}/${PACK_FILE}`;
}

// ============================
// Main logic
// ============================

/** Reads owner/name, a github.com repo link, or an https link with ?repo=owner/name. Anything else is null. */
export function parseRepoRef(text: string): RepoRef | null {
	const value = text.trim();
	if (value.includes("://")) return parseUrlRef(value);
	return parseOwnerName(value);
}

/** Downloads the pack file and its repo ids. The hash covers the exact downloaded bytes. */
export async function fetchPack(ref: RepoRef, fetcher: Fetcher = fetch): Promise<FetchedPack> {
	const repo = checkedRef(ref);
	const ids = await requestBody(fetcher, repoApiUrl(repo), readRepoIds);
	const bytes = await requestBody(fetcher, packFileUrl(repo), readLimitedBytes);
	const text = decodeText(bytes);
	const pack = parsePackText(text);
	return { pack, sha256: await sha256Hex(bytes), ownerId: ids.ownerId, repoId: ids.repoId, text };
}
