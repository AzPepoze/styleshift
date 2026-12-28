/// <reference types="bun" />
import { mkdirSync, rmSync, writeFileSync } from "fs";
import path from "path";

// ============================
// Config
// ============================

export const REPO = path.resolve(import.meta.dir, "../..");
export const OUT_DIR = path.join(REPO, "out/browser");
export const PROFILES_DIR = path.join(OUT_DIR, "profiles");
export const CHROMIUM_BIN = process.env.CHROMIUM_BIN ?? "/usr/bin/chromium";
export const FIREFOX_BIN = process.env.FIREFOX_BIN ?? "/usr/bin/firefox";
const WEB_EXT = path.join(REPO, "node_modules/.bin/web-ext");
const WINDOW_SIZE = "--window-size=1920,1080";
const PROCESS_TIMEOUT_MS = 60000;
const POLL_MS = 50;
/** Lets BiDi evaluate, activate and capture on extension pages (test profiles only). */
const FIREFOX_SYSTEM_ACCESS = { MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" };

export type BrowserName = "chromium" | "firefox";

// ============================
// Helpers
// ============================

/** The message of the last error a poll saw, or an empty string when it saw none. Polls keep retrying through errors. */
export function lastErrorNote(error: unknown): string {
	if (error === null) return "";
	return ` (last error: ${String((error as Error).message ?? error)})`;
}

/** Polls `check` until it returns a value. Rejects after `timeoutMs`, naming the last error. Errors thrown by `check` count as "not yet". */
export async function waitFor<T>(
	check: () => Promise<T | null | undefined | false>,
	label: string,
	timeoutMs = PROCESS_TIMEOUT_MS,
): Promise<T> {
	const deadline = Date.now() + timeoutMs;
	let lastError: unknown = null;
	for (;;) {
		const value = await check().catch((error) => {
			lastError = error;
			return null;
		});
		if (value) return value;
		if (Date.now() >= deadline)
			throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label}${lastErrorNote(lastError)}`);
		await Bun.sleep(POLL_MS);
	}
}

/** Asks the OS for an unused localhost port by binding port 0, then releases it. */
export function freePort(): number {
	const server = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
	const port = server.port;
	server.stop(true);
	return port;
}

/** True when something accepts TCP connections on the port. */
export async function portOpen(port: number): Promise<boolean> {
	try {
		const socket = await Bun.connect({ hostname: "127.0.0.1", port, socket: { data() {}, error() {}, close() {} } });
		socket.end();
		return true;
	} catch {
		return false;
	}
}

/** Makes a new empty profile folder under out/browser/profiles. */
export function freshProfile(browser: BrowserName): string {
	const dir = path.join(PROFILES_DIR, `${browser}-${process.pid}-${Date.now()}`);
	mkdirSync(dir, { recursive: true });
	return dir;
}

// ============================
// Launch
// ============================

/** Starts headless Chromium on `port` with the built extensions loaded (none when the list is empty). */
export function startChromium(port: number, profile: string, extensionDirs: string[]): Bun.Subprocess {
	const args = [
		CHROMIUM_BIN,
		"--headless=new",
		"--no-first-run",
		"--no-default-browser-check",
		"--disable-gpu",
		WINDOW_SIZE,
		`--remote-debugging-port=${port}`,
		`--user-data-dir=${profile}`,
	];
	if (extensionDirs.length > 0) {
		const list = extensionDirs.join(",");
		args.push(`--load-extension=${list}`, `--disable-extensions-except=${list}`);
	}
	args.push("about:blank");
	return Bun.spawn(args, { stdout: "ignore", stderr: "ignore" });
}

/** Starts headless Firefox with a BiDi port on `port`. With an extension dir, web-ext installs it in the profile. */
export function startFirefox(port: number, profile: string, extensionDir: string | null): Bun.Subprocess {
	writeFileSync(
		path.join(profile, "user.js"),
		[
			`user_pref("extensions.webextOptionalPermissionPrompts", false);`,
			`user_pref("xpinstall.signatures.required", false);`,
			`user_pref("browser.shell.checkDefaultBrowser", false);`,
			`user_pref("browser.aboutwelcome.enabled", false);`,
		].join("\n") + "\n",
	);
	if (extensionDir) {
		return Bun.spawn(
			[
				WEB_EXT,
				"run",
				"--source-dir",
				extensionDir,
				"--target=firefox-desktop",
				"--firefox-binary",
				FIREFOX_BIN,
				"--firefox-profile",
				profile,
				"--keep-profile-changes",
				"--no-input",
				"--no-reload",
				"--start-url",
				"about:blank",
				"--arg=--headless",
				`--arg=--remote-debugging-port=${port}`,
				`--arg=${WINDOW_SIZE}`,
			],
			{ cwd: REPO, stdout: "ignore", stderr: "ignore", env: { ...process.env, ...FIREFOX_SYSTEM_ACCESS } },
		);
	}
	return Bun.spawn(
		[
			FIREFOX_BIN,
			"--headless",
			"--no-remote",
			"--profile",
			profile,
			`--remote-debugging-port=${port}`,
			WINDOW_SIZE,
			"about:blank",
		],
		{ stdout: "ignore", stderr: "ignore", env: { ...process.env, ...FIREFOX_SYSTEM_ACCESS } },
	);
}

// ============================
// Kill
// ============================

/** Process ids whose command line uses this profile folder. Our own process is never included. */
export function profileProcessIds(profile: string): number[] {
	const found = Bun.spawnSync(["pgrep", "-f", profile]).stdout.toString();
	return found
		.split("\n")
		.filter(Boolean)
		.map(Number)
		.filter((pid) => pid !== process.pid);
}

/** Process ids started with this remote debugging port (exact match, not a prefix). */
export function portProcessIds(port: number): number[] {
	const found = Bun.spawnSync(["pgrep", "-f", `remote-debugging-port=${port}( |$)`]).stdout.toString();
	return found
		.split("\n")
		.filter(Boolean)
		.map(Number)
		.filter((pid) => pid !== process.pid);
}

/** Kills the launched processes and every browser process that uses the profile, then deletes the profile. */
export async function killBrowser(procs: Bun.Subprocess[], profile: string): Promise<void> {
	for (const proc of procs) proc.kill("SIGKILL");
	Bun.spawnSync(["pkill", "-KILL", "-f", profile]);
	await waitFor(async () => profileProcessIds(profile).length === 0, `the processes of ${profile} to end`);
	rmSync(profile, { recursive: true, force: true });
}
