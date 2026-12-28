/// <reference types="bun" />
import { existsSync, readFileSync } from "fs";
import path from "path";
import { type Driver, connectChromium, connectFirefox } from "./driver";
import {
	type BrowserName,
	freePort,
	freshProfile,
	killBrowser,
	portOpen,
	startChromium,
	startFirefox,
	waitFor,
} from "./launch";

// ============================
// Config
// ============================

export const PAGE_DIR = path.join(import.meta.dir, "page");
const BROWSER_START_TIMEOUT_MS = 60000;
const PAGE_TYPES: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".css": "text/css",
	".js": "text/javascript",
};

// ============================
// Types
// ============================

/** A browser that is running with one build of the extension (or none). */
export interface OpenedBrowser {
	driver: Driver;
	procs: Bun.Subprocess[];
	profile: string;
	browserPort: number;
}

// ============================
// Helpers
// ============================

/** Name from the manifest of a built extension folder. */
export function manifestNameOf(buildDir: string): string {
	const manifest = JSON.parse(readFileSync(path.join(buildDir, "manifest.json"), "utf8"));
	return manifest.name;
}

/** Project id from its config file. Engine class names of a build start with it. */
export async function projectIdOf(project: string): Promise<string> {
	const module = await import(path.join(project, "styleshift.config.ts"));
	return module.default.id;
}

/** Serves the neutral test page folder on a free port. Returns its URL and a stop function. */
export function startPageServer(): { url: string; stop: () => void } {
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: freePort(),
		fetch(request) {
			const { pathname } = new URL(request.url);
			const file = path.join(PAGE_DIR, pathname === "/" ? "index.html" : pathname);
			if (!file.startsWith(PAGE_DIR) || !existsSync(file)) return new Response("not found", { status: 404 });
			return new Response(Bun.file(file), {
				headers: { "content-type": PAGE_TYPES[path.extname(file)] ?? "text/plain" },
			});
		},
	});
	return { url: `http://127.0.0.1:${server.port}/`, stop: () => server.stop(true) };
}

/**
 * Starts a fresh browser with `buildDir` loaded (none when null) and returns a driver once the page is ready.
 * The browser process is killed by killBrowser, not here.
 */
export async function openBrowser(browser: BrowserName, buildDirs: string[]): Promise<OpenedBrowser> {
	const profile = freshProfile(browser);
	const browserPort = freePort();
	const extensionName = buildDirs.length > 0 ? manifestNameOf(buildDirs[0]) : null;
	const procs: Bun.Subprocess[] = [];
	if (browser === "chromium") {
		procs.push(startChromium(browserPort, profile, buildDirs));
		await waitFor(() => portOpen(browserPort), "the Chromium debug port", BROWSER_START_TIMEOUT_MS);
		const driver = await connectChromium(browserPort, extensionName);
		return { driver, procs, profile, browserPort };
	}
	procs.push(startFirefox(browserPort, profile, buildDirs[0] ?? null));
	await waitFor(() => portOpen(browserPort), "the Firefox debug port", BROWSER_START_TIMEOUT_MS);
	const driver = await connectFirefox(browserPort, extensionName);
	return { driver, procs, profile, browserPort };
}

/** Kills an opened browser and removes its profile. */
export async function closeBrowser(opened: OpenedBrowser): Promise<void> {
	await opened.driver.close().catch(() => {});
	await killBrowser(opened.procs, opened.profile);
}

/**
 * Sends an app command (the same ones the shortcuts send) from the extension background to every tab of `origin`.
 * Tabs whose address is not known (no tabs permission) are tried too; a tab without the content script ignores it.
 */
export function appCommandScript(origin: string, command: string): string {
	return `(async () => {
		const tabs = await chrome.tabs.query({});
		const pageTabs = tabs.filter((tab) => tab.url === undefined || tab.url.startsWith(${JSON.stringify(origin)}));
		for (const tab of pageTabs) chrome.tabs.sendMessage(tab.id, ${JSON.stringify(command)}).catch(() => {});
		return pageTabs.length;
	})()`;
}
