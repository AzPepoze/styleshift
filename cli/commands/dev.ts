import chokidar from "chokidar";
import * as path from "path";
import type { ParsedArgs } from "../shared/args";
import { buildExtension, type BuildOptions } from "../shared/extension-build";
import { log } from "../shared/logger";
import { SRC } from "../shared/paths";
import { loadProject, type Project } from "../shared/project";
import { WEB_EXT, startTool } from "../shared/tools";

// ============================
// Config
// ============================

const DEBOUNCE_MS = 150;
const IGNORED_FOLDERS = /(^|[/\\])(out|node_modules|\.git)([/\\]|$)/;
const FIREFOX = "firefox";
const CHROMIUM = "chromium";
const FIREFOX_PREFS = ["--pref", "gfx.webrender.all=true"];
const CHROMIUM_TARGET = ["--target=chromium"];

// ============================
// Helpers
// ============================

function browserOf(args: ParsedArgs): string {
	return args.flags.has("--firefox") ? FIREFOX : CHROMIUM;
}

function webExtArgs(browser: string, sourceDir: string): string[] {
	const target = browser === FIREFOX ? FIREFOX_PREFS : CHROMIUM_TARGET;
	return ["run", ...target, "--source-dir", sourceDir];
}

function startBrowser(project: Project, browser: string) {
	const sourceDir = path.join(project.outDir, browser);
	const child = startTool(WEB_EXT, webExtArgs(browser, sourceDir), project.dir);
	child.on("exit", (code) => process.exit(code ?? 0));
}

/** Rebuilds after a burst of changes. Builds run one after another. */
function createRebuild(options: BuildOptions): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let queue: Promise<void> = Promise.resolve();
	return () => {
		clearTimeout(timer);
		timer = setTimeout(() => {
			queue = queue.then(() => buildExtension(options)).catch((error) => log.error("Rebuild failed", error));
		}, DEBOUNCE_MS);
	};
}

function watchSources(project: Project, onChange: () => void) {
	chokidar.watch([project.dir, SRC], { ignored: IGNORED_FOLDERS, ignoreInitial: true }).on("all", onChange);
}

// ============================
// Main logic
// ============================

/** Builds, starts the browser with web-ext, and rebuilds when the project or the framework source changes. */
export async function runDev(args: ParsedArgs): Promise<void> {
	const project = await loadProject(args.projectDir);
	const browser = browserOf(args);
	const options: BuildOptions = { project, isProduction: false };
	await buildExtension(options);
	startBrowser(project, browser);
	watchSources(project, createRebuild(options));
}
