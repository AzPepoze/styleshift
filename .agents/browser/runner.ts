/// <reference types="bun" />
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import { type Driver, connectChromium, connectFirefox, evaluateInTarget } from "./driver";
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
const USER_SCRIPTS_PERMISSION = "userScripts";
const CHROMIUM_EXTENSIONS_PAGE = "chrome://extensions";
const GRANT_BUTTON_ID = "styleshift-grant-user-scripts";
const GRANT_ANSWER_SCRIPT = `document.getElementById(${JSON.stringify(GRANT_BUTTON_ID)})?.dataset.answer ?? null`;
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

/** Thrown by a scenario that cannot run on this browser. The run reports it as skipped, not as passed. */
export class ScenarioSkipped extends Error {}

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

/** The manifest fields the harness reads from a built folder. */
export interface ManifestLike {
	name: string;
	permissions?: string[];
	optional_permissions?: string[];
	options_page?: string;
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

/** The manifest of a built browser folder. */
function readManifest(buildDir: string): ManifestLike {
	return JSON.parse(readFileSync(path.join(buildDir, "manifest.json"), "utf8"));
}

/** JS for chrome://extensions: turns on "Allow User Scripts" for the extension with this name. Resolves false until it is listed. */
function allowUserScriptsScript(extensionName: string): string {
	return `(async () => {
		const extensions = await chrome.developerPrivate.getExtensionsInfo();
		const found = extensions.find((item) => item.name === ${JSON.stringify(extensionName)});
		if (!found) return false;
		await chrome.developerPrivate.updateExtensionConfiguration({ extensionId: found.id, userScriptsAccess: true });
		return true;
	})()`;
}

/** Chromium: opens chrome://extensions in a tab of its own, turns on "Allow User Scripts", and closes the tab. */
async function allowChromiumUserScripts(port: number, extensionName: string): Promise<void> {
	const tab = await (
		await fetch(`http://127.0.0.1:${port}/json/new?${CHROMIUM_EXTENSIONS_PAGE}`, { method: "PUT" })
	).json();
	try {
		await waitFor(
			() => evaluateInTarget<boolean>(tab.webSocketDebuggerUrl, allowUserScriptsScript(extensionName)),
			`the Allow User Scripts switch of ${extensionName}`,
		);
	} finally {
		await fetch(`http://127.0.0.1:${port}/json/close/${tab.id}`);
	}
}

/** Firefox: opens the extension's options page and asks for the optional userScripts permission there (a user gesture). */
async function grantFirefoxUserScripts(driver: Driver, manifest: ManifestLike): Promise<void> {
	if (!manifest.options_page) throw new Error(`${manifest.name} needs an options page to ask for userScripts`);
	const optionsUrl = await driver.extensionEvaluate<string>(
		`browser.runtime.getURL(${JSON.stringify(manifest.options_page)})`,
		manifest.name,
	);
	await driver.goto(optionsUrl);
	await driver.evaluate(grantButtonScript());
	await driver.key("Enter");
	const answer = await waitFor(
		async () => (await driver.evaluate<string | null>(GRANT_ANSWER_SCRIPT)) ?? false,
		`the userScripts answer of ${manifest.name}`,
	);
	if (answer !== "true") throw new Error(`Firefox did not grant userScripts to ${manifest.name}: ${answer}`);
}

/** JS: a button on the options page that asks for userScripts when clicked. The key press below is the user gesture. */
function grantButtonScript(): string {
	return `(() => {
		const button = document.createElement("button");
		button.id = ${JSON.stringify(GRANT_BUTTON_ID)};
		button.addEventListener("click", () => {
			browser.permissions.request({ permissions: [${JSON.stringify(USER_SCRIPTS_PERMISSION)}] }).then(
				(granted) => { button.dataset.answer = String(granted); },
				(error) => { button.dataset.answer = "error: " + error.message; },
			);
		});
		document.body.append(button);
		button.focus();
		return true;
	})()`;
}

/** Turns on user scripts for every build whose manifest declares the permission (required before packs can register). */
async function allowUserScripts(
	browser: BrowserName,
	port: number,
	driver: Driver,
	buildDirs: string[],
): Promise<void> {
	for (const buildDir of buildDirs) {
		const manifest = readManifest(buildDir);
		if (browser === "chromium" && manifest.permissions?.includes(USER_SCRIPTS_PERMISSION)) {
			await allowChromiumUserScripts(port, manifest.name);
		}
		if (browser === "firefox" && manifest.optional_permissions?.includes(USER_SCRIPTS_PERMISSION)) {
			await grantFirefoxUserScripts(driver, manifest);
		}
	}
}

/**
 * Starts the browser on its port, connects a driver and turns on user scripts. Every process it starts goes into `procs`.
 * The first build (if any) names the extension the driver reads from.
 */
async function startAndConnect(
	browser: BrowserName,
	browserPort: number,
	profile: string,
	buildDirs: string[],
	procs: Bun.Subprocess[],
): Promise<Driver> {
	const extensionName = buildDirs.length > 0 ? manifestNameOf(buildDirs[0]) : null;
	if (browser === "chromium") {
		procs.push(startChromium(browserPort, profile, buildDirs));
		await waitFor(() => portOpen(browserPort), "the Chromium debug port", BROWSER_START_TIMEOUT_MS);
		const driver = await connectChromium(browserPort, extensionName);
		await allowUserScripts(browser, browserPort, driver, buildDirs);
		return driver;
	}
	procs.push(startFirefox(browserPort, profile, buildDirs[0] ?? null));
	await waitFor(() => portOpen(browserPort), "the Firefox debug port", BROWSER_START_TIMEOUT_MS);
	const driver = await connectFirefox(browserPort, extensionName, buildDirs.slice(1));
	await allowUserScripts(browser, browserPort, driver, buildDirs);
	return driver;
}

/**
 * Starts a fresh browser with the builds loaded and returns a driver once the page is ready.
 * Builds that declare userScripts get it turned on first. When any step fails, every process it started is killed
 * before the error is thrown, so a failed open leaves nothing running.
 */
export async function openBrowser(browser: BrowserName, buildDirs: string[]): Promise<OpenedBrowser> {
	const profile = freshProfile(browser);
	const browserPort = freePort();
	const procs: Bun.Subprocess[] = [];
	try {
		const driver = await startAndConnect(browser, browserPort, profile, buildDirs, procs);
		return { driver, procs, profile, browserPort };
	} catch (error) {
		await killBrowser(procs, profile);
		throw error;
	}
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
