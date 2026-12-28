import type { Finding } from "../types";

// ============================
// Config
// ============================

export const EXCERPT_LENGTH = 160;
export const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/;
export const LINE_BREAKS = /\r\n|[\n\r\u2028\u2029]/g;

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

export function finding(rule: RuleId, where: Finding["where"], location?: Location): Finding {
	const info = RULES[rule];
	return { rule, severity: info.severity, message: info.message, where, ...location };
}
export function locationAt(line: number, lines: string[]): Location {
	return { line, excerpt: (lines[line - 1] ?? "").slice(0, EXCERPT_LENGTH) };
}
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}
