import type { Finding } from "../types";

// ============================
// Config
// ============================

export const EXCERPT_LENGTH = 160;
export const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/;
export const LINE_BREAKS = /\r\n|[\n\r\u2028\u2029]/g;
const SCHEME_URL = /\b(?:https?|wss?):\/\/([^\s/?#'"`()\\,;<>]+)/gi;
const PROTOCOL_RELATIVE_URL = /(?:^|[\s"'(=,])\/\/([^\s/?#'"`()\\,;<>]+)/g;
const AUTHORITY_HOST = /^(?:[^@]*@)?([a-z0-9.-]+)(?::\d+)?$/i;
const SKIPPED_HOSTS = ["www.w3.org"];

export const RULES = {
	network: {
		severity: "warning",
		message: "The pack can send data to other servers over the network.",
	},
	"run-text": {
		severity: "danger",
		message: "The pack can run text as code.",
	},
	cookies: {
		severity: "danger",
		message: "The pack can read or change cookies.",
	},
	"page-storage": {
		severity: "warning",
		message: "The pack can read or change data that the site keeps in your browser.",
	},
	passwords: {
		severity: "danger",
		message: "The pack looks for password fields on the page.",
	},
	keys: {
		severity: "warning",
		message: "The pack can watch what you type on the page.",
	},
	"hidden-code": {
		severity: "danger",
		message: "The pack hides code inside an encoded text string.",
	},
	"hard-to-read": {
		severity: "warning",
		message: "The code is written in a way that is hard to read.",
	},
	indirect: {
		severity: "warning",
		message: "The pack reads page properties by a name it builds while it runs.",
	},
	"css-url": {
		severity: "warning",
		message: "The styles load a file from another server.",
	},
	address: {
		severity: "info",
		message: "The pack refers to a website address.",
	},
	"all-sites": {
		severity: "info",
		message: "The pack can run on every website.",
	},
	"does-not-parse": {
		severity: "danger",
		message: "The code can't be read, so what it does can't be checked.",
	},
} as const;

// ============================
// Types
// ============================

export type Location = { line: number; excerpt: string };
export type RuleId = keyof typeof RULES;

// ============================
// Helpers
// ============================

export function finding(rule: RuleId, where: Finding["where"], location?: Location, detail?: string): Finding {
	const info = RULES[rule];
	const item: Finding = { rule, severity: info.severity, message: info.message, where, ...location };
	return detail === undefined ? item : { ...item, detail };
}

export function locationAt(line: number, lines: string[]): Location {
	return { line, excerpt: (lines[line - 1] ?? "").slice(0, EXCERPT_LENGTH) };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

/** Every string inside a value, at any depth. Object keys are not included. */
export function stringsOf(value: unknown): string[] {
	if (typeof value === "string") return [value];
	if (Array.isArray(value)) return value.flatMap(stringsOf);
	if (isRecord(value)) return Object.values(value).flatMap(stringsOf);
	return [];
}

function hostOfAuthority(authority: string): string | undefined {
	const match = AUTHORITY_HOST.exec(authority);
	return match === null ? undefined : match[1].toLowerCase();
}

/** The distinct hosts of http, https, ws, wss and protocol-relative URLs in a text, without the W3C namespace host. */
export function addressHosts(text: string): string[] {
	const authorities = [...text.matchAll(SCHEME_URL), ...text.matchAll(PROTOCOL_RELATIVE_URL)].map((match) => match[1]);
	const hosts = authorities.flatMap((authority) => {
		const host = hostOfAuthority(authority);
		return host === undefined || SKIPPED_HOSTS.includes(host) ? [] : [host];
	});
	return [...new Set(hosts)];
}
