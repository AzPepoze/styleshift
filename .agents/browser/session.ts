/// <reference types="bun" />
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import path from "path";
import { OUT_DIR, type BrowserName, portOpen } from "./launch";

// ============================
// Config
// ============================

export const SESSION_IDLE_MS = 30 * 60 * 1000;
export const DAEMON_FILE = path.join(import.meta.dir, "daemon.ts");

// ============================
// Types
// ============================

/** What a running session writes to its session file, so other commands can reach it. */
export interface SessionInfo {
	browser: BrowserName;
	project: string;
	daemonPid: number;
	commandPort: number;
	browserPort: number;
	pageUrl: string;
	profile: string;
}

// ============================
// Session file
// ============================

export function sessionFile(browser: BrowserName): string {
	return path.join(OUT_DIR, `session-${browser}.json`);
}

export function readSession(browser: BrowserName): SessionInfo | null {
	const file = sessionFile(browser);
	if (!existsSync(file)) return null;
	return JSON.parse(readFileSync(file, "utf8")) as SessionInfo;
}

export function writeSession(info: SessionInfo): void {
	mkdirSync(OUT_DIR, { recursive: true });
	writeFileSync(sessionFile(info.browser), JSON.stringify(info, null, 2));
}

export function removeSession(browser: BrowserName): void {
	rmSync(sessionFile(browser), { force: true });
}

/** Sends one command to a running session and returns its reply. */
export async function callSession(session: SessionInfo, op: string, args: Record<string, unknown> = {}): Promise<any> {
	const response = await fetch(`http://127.0.0.1:${session.commandPort}/`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ op, args }),
	});
	const reply = await response.json();
	if (!reply.ok) throw new Error(reply.error);
	return reply.value;
}

/** True when the session's command port still answers. A session that died leaves a file behind. */
export async function sessionAlive(session: SessionInfo): Promise<boolean> {
	return portOpen(session.commandPort);
}
