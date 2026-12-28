/// <reference types="bun" />
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import { type Driver, connectChromium, connectFirefox } from "./driver";
import {
	REPO,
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
export const TEST_PROJECT = path.join(import.meta.dir, "project");
export const APP_PROJECT = path.join(REPO, "app");
const BROWSER_START_TIMEOUT_MS = 60000;
const PAGE_TYPES: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".css": "text/css",
	".js": "text/javascript",
};
const CONFIG_FILE = "styleshift.config.ts";
const BASE_CONFIG_NAME = "base.config";
const OUT_NAME = "out";
const FRAMEWORK_LINK = "framework";
const BUILD_TEMP_PREFIX = "styleshift-builds-";
const CLI_MAIN = path.join(REPO, "cli/main.ts");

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

/**
 * One project a scenario loads. Without `id` or `name` the project folder is built in place. With either,
 * a copy outside the repo gets that change in its config, and the copy is built.
 */
export interface BuildEntry {
	project: string;
	id?: string;
	name?: string;
}

/** An extension a scenario drives: its project id, selector prefix and manifest name. */
export interface ExtensionInfo {
	id: string;
	prefix: string;
	name: string;
}

/** A built entry: the folder holding out/<browser>, and what its extension is called. */
export interface BuiltProject extends ExtensionInfo {
	dir: string;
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
	const module = await import(path.join(project, CONFIG_FILE));
	return module.default.id;
}

/** Entries that build the same folder with the same change share one build. */
export function buildKey(entry: BuildEntry): string {
	return JSON.stringify([path.resolve(entry.project), entry.id ?? null, entry.name ?? null]);
}

/** The config wrapper of a copy: the original config with only the fields the entry sets replaced. */
function configWrapper(entry: BuildEntry): string {
	const overrides: Record<string, string> = {};
	if (entry.id !== undefined) overrides.id = entry.id;
	if (entry.name !== undefined) overrides.name = entry.name;
	return [
		`import base from "./${BASE_CONFIG_NAME}";`,
		`import { defineConfig } from "#api/config";`,
		`export default defineConfig({ ...base, ...${JSON.stringify(overrides)} });`,
		"",
	].join("\n");
}

/**
 * Package imports of a copy. Import targets must stay inside the copy's package, so they point at a symlink
 * to the repo's src, with the repo's import map otherwise unchanged.
 */
function writeCopyPackage(dir: string): void {
	const repoPackage = JSON.parse(readFileSync(path.join(REPO, "package.json"), "utf8"));
	const srcPrefix = "./src/";
	const imports = Object.fromEntries(
		Object.entries(repoPackage.imports).map(([key, target]) => [
			key,
			String(target).replace(srcPrefix, `./${FRAMEWORK_LINK}/`),
		]),
	);
	symlinkSync(path.join(REPO, "src"), path.join(dir, FRAMEWORK_LINK));
	writeFileSync(path.join(dir, "package.json"), JSON.stringify({ private: true, type: "module", imports }, null, 2));
}

/** Copies a project folder (without its out folder) to `dir` and gives the copy the entry's config overrides. */
function copyProject(entry: BuildEntry, dir: string): void {
	const project = path.resolve(entry.project);
	const outDir = path.join(project, OUT_NAME);
	cpSync(project, dir, { recursive: true, filter: (source) => source !== outDir });
	renameSync(path.join(dir, CONFIG_FILE), path.join(dir, `${BASE_CONFIG_NAME}.ts`));
	writeFileSync(path.join(dir, CONFIG_FILE), configWrapper(entry));
	writeCopyPackage(dir);
}

// ============================
// Builds
// ============================

/** Builds one folder with the StyleShift CLI, for every browser. */
export async function buildProject(project: string): Promise<void> {
	const proc = Bun.spawn(["bun", CLI_MAIN, "build", "--project", project], {
		cwd: REPO,
		stdout: "pipe",
		stderr: "pipe",
	});
	const [code, output] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
	if (code !== 0) throw new Error(`Build of ${project} failed: ${output}`);
}

/** Builds one entry, in place or as a copy under `tempRoot`. */
async function buildEntry(entry: BuildEntry, tempRoot: string, index: number): Promise<BuiltProject> {
	const isCopy = entry.id !== undefined || entry.name !== undefined;
	const dir = isCopy ? path.join(tempRoot, String(index)) : path.resolve(entry.project);
	if (isCopy) copyProject(entry, dir);
	await buildProject(dir);
	const id = await projectIdOf(dir);
	const name = manifestNameOf(path.join(dir, OUT_NAME, "chromium"));
	return { dir, id, name, prefix: `${id}-` };
}

/** Builds each distinct entry once. Copies go under `tempRoot`, which the caller removes. */
export async function buildEntries(entries: BuildEntry[], tempRoot: string): Promise<Map<string, BuiltProject>> {
	const built = new Map<string, BuiltProject>();
	for (const entry of entries) {
		const key = buildKey(entry);
		if (!built.has(key)) built.set(key, await buildEntry(entry, tempRoot, built.size));
	}
	return built;
}

/** A fresh folder for the copies of one run. */
export function makeBuildTempRoot(): string {
	return mkdtempSync(path.join(os.tmpdir(), BUILD_TEMP_PREFIX));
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
	const driver = await connectFirefox(browserPort, extensionName, buildDirs.slice(1));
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
