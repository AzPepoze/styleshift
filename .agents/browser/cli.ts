/// <reference types="bun" />
import path from "path";
import {
	DEFAULT_BUILDS,
	SCENARIOS,
	type Scenario,
	type ScenarioResult,
	isErrorLine,
	scenarioContext,
} from "./scenarios";
import { rmSync } from "fs";
import { type BrowserName, REPO, killBrowser, waitFor } from "./launch";
import { DAEMON_FILE, type SessionInfo, callSession, readSession, removeSession, sessionAlive } from "./session";
import {
	type BuiltProject,
	buildEntries,
	buildKey,
	closeBrowser,
	ScenarioSkipped,
	makeBuildTempRoot,
	openBrowser,
	startPageServer,
} from "./runner";

/** The extension logs this line when its page boot has finished. Scenarios wait for it before they start. */
const READY_LOG = "bootstrap complete";

// ============================
// Config
// ============================

const DEFAULT_PROJECT = path.join(REPO, "app");
const START_TIMEOUT_MS = 90000;
const STOP_TIMEOUT_MS = 30000;
const USAGE = `usage: bun .agents/browser/cli.ts <command> [--firefox] [--project <dir>]
  start | stop | status
  open <url|page> | eval <js> | ext-eval <js> | click <selector> | key <name> | reload
  screenshot <name> | logs [--errors]
  scenario <name|all>`;

// ============================
// Types
// ============================

/** A scenario result. A skipped scenario is ok, with the reason in `skipped`. */
type RunResult = ScenarioResult & { skipped?: string };

interface Options {
	command: string;
	positional: string[];
	/** "both" runs the scenarios on Chromium and Firefox at the same time. */
	browser: BrowserName | "both";
	project: string;
	errors: boolean;
}

// ============================
// Arguments
// ============================

export function parseOptions(argv: string[]): Options {
	const positional: string[] = [];
	let browser: BrowserName | "both" = "chromium";
	let project = DEFAULT_PROJECT;
	let errors = false;
	for (let index = 0; index < argv.length; index++) {
		const arg = argv[index];
		if (arg === "--firefox") browser = "firefox";
		else if (arg === "--both") browser = "both";
		else if (arg === "--errors") errors = true;
		else if (arg === "--project") project = path.resolve(argv[++index] ?? "");
		else positional.push(arg);
	}
	const [command = "", ...rest] = positional;
	return { command, positional: rest, browser, project, errors };
}

// ============================
// Session commands
// ============================

async function startSession(options: Options): Promise<SessionInfo> {
	const existing = readSession(options.browser);
	if (existing && (await sessionAlive(existing))) return existing;
	const daemon = Bun.spawn(["bun", DAEMON_FILE, "--browser", options.browser, "--project", options.project], {
		stdin: "ignore",
		stdout: "ignore",
		stderr: "ignore",
	});
	daemon.unref();
	return waitFor(
		async () => {
			const session = readSession(options.browser);
			return session && (await sessionAlive(session)) ? session : null;
		},
		"the session to start",
		START_TIMEOUT_MS,
	);
}

/** Stops a running session. If its command port is gone, kills what is left of its browser. */
async function stopSession(browser: BrowserName): Promise<void> {
	const session = readSession(browser);
	if (!session) return;
	if (await sessionAlive(session)) {
		await callSession(session, "stop");
		await waitFor(async () => !(await sessionAlive(session)), "the session to stop", STOP_TIMEOUT_MS);
	} else {
		await killBrowser([], session.profile);
	}
	removeSession(browser);
}

async function runSessionCommand(options: Options): Promise<unknown> {
	const session = readSession(options.browser);
	if (!session || !(await sessionAlive(session))) throw new Error(`No ${options.browser} session. Run start first.`);
	return callSession(session, opFor(options.command, options.positional[0] ?? ""), commandArgs(options));
}

/** The session command for a CLI command. `open page` opens the test page the session started with. */
function opFor(command: string, value: string): string {
	if (command === "open") return value === "page" ? "page" : "goto";
	if (command === "screenshot") return "shot";
	return command;
}

function commandArgs(options: Options): Record<string, unknown> {
	const [value = ""] = options.positional;
	switch (options.command) {
		case "open":
			return { url: value };
		case "eval":
		case "ext-eval":
			return { js: value };
		case "click":
			return { selector: value };
		case "key":
			return { name: value };
		case "screenshot":
			return { name: value };
		case "logs":
			return { errors: String(options.errors) };
		default:
			return {};
	}
}

// ============================
// Scenarios
// ============================

/** The projects a scenario loads, as built for this run. */
function buildsOf(scenario: Scenario, built: Map<string, BuiltProject>): BuiltProject[] {
	return (scenario.builds ?? DEFAULT_BUILDS).map((entry) => built.get(buildKey(entry))!);
}

async function runOneScenario(
	scenario: Scenario,
	browser: BrowserName,
	pageUrl: string,
	builds: BuiltProject[],
): Promise<RunResult> {
	const started = performance.now();
	const buildDirs = builds.map((build) => path.join(build.dir, "out", browser));
	const opened = await openBrowser(browser, buildDirs);
	try {
		await opened.driver.goto(pageUrl);
		await waitFor(
			async () => opened.driver.consoleLines().filter((line) => line.text.includes(READY_LOG)).length >= builds.length,
			"every extension to finish booting on the page",
		);
		await scenario.run(scenarioContext(opened.driver, browser, pageUrl, builds));
		const errors = opened.driver.consoleLines().filter(isErrorLine);
		if (errors.length > 0) throw new Error(`Logged errors: ${errors.map((line) => line.text).join(" | ")}`);
		return { name: scenario.name, browser, ok: true, ms: performance.now() - started };
	} catch (error) {
		if (error instanceof ScenarioSkipped) {
			return { name: scenario.name, browser, ok: true, ms: performance.now() - started, skipped: error.message };
		}
		return {
			name: scenario.name,
			browser,
			ok: false,
			ms: performance.now() - started,
			error: String((error as Error).message ?? error),
		};
	} finally {
		await closeBrowser(opened);
	}
}

/** Set when a browser fails to open. The other browser then stops after its current scenario. */
interface RunState {
	failed: boolean;
}

/** Runs the named scenarios (or all) on a fresh browser each, then prints one table with times. */
async function runScenarios(name: string, browser: BrowserName | "both"): Promise<boolean> {
	const selected = name === "all" ? SCENARIOS : SCENARIOS.filter((scenario) => scenario.name === name);
	if (selected.length === 0)
		throw new Error(`No scenario "${name}". Known: ${SCENARIOS.map((s) => s.name).join(", ")}`);
	const browsers: BrowserName[] = browser === "both" ? ["chromium", "firefox"] : [browser];
	const started = performance.now();
	const tempRoot = makeBuildTempRoot();
	try {
		const entries = selected.flatMap((scenario) => scenario.builds ?? DEFAULT_BUILDS);
		const built = await buildEntries(entries, tempRoot);
		const results = await runOnEachBrowser(selected, browsers, built);
		printResults(results, performance.now() - started);
		return results.every((result) => result.ok);
	} finally {
		rmSync(tempRoot, { recursive: true, force: true });
	}
}

/** Runs the scenarios on every browser at once. Every browser is closed before a failure is thrown. */
async function runOnEachBrowser(
	selected: Scenario[],
	browsers: BrowserName[],
	built: Map<string, BuiltProject>,
): Promise<RunResult[]> {
	const page = startPageServer();
	const state: RunState = { failed: false };
	try {
		const outcomes = await Promise.allSettled(
			browsers.map(async (name) => {
				try {
					return await runBrowserScenarios(selected, name, page.url, built, state);
				} catch (error) {
					state.failed = true;
					throw error;
				}
			}),
		);
		const results: RunResult[] = [];
		for (const outcome of outcomes) {
			if (outcome.status === "rejected") throw outcome.reason;
			results.push(...outcome.value);
		}
		return results;
	} finally {
		page.stop();
	}
}

async function runBrowserScenarios(
	selected: Scenario[],
	browser: BrowserName,
	pageUrl: string,
	built: Map<string, BuiltProject>,
	state: RunState,
) {
	const results: RunResult[] = [];
	for (const scenario of selected) {
		if (state.failed) break;
		results.push(await runOneScenario(scenario, browser, pageUrl, buildsOf(scenario, built)));
	}
	return results;
}

function printResults(results: RunResult[], totalMs: number): void {
	for (const result of results) {
		const status = result.skipped ? "SKIP" : result.ok ? "PASS" : "FAIL";
		const detail = result.skipped ?? result.error ?? "";
		const reason = detail ? `  ${detail}` : "";
		console.log(
			`${result.browser.padEnd(9)} ${result.name.padEnd(14)} ${status} ${(result.ms / 1000).toFixed(2)}s${reason}`,
		);
	}
	const slowest = [...results].sort((a, b) => b.ms - a.ms)[0];
	console.log(
		`total ${(totalMs / 1000).toFixed(2)}s, slowest ${slowest?.name ?? "-"} ${((slowest?.ms ?? 0) / 1000).toFixed(2)}s`,
	);
	const passed = results.filter((result) => result.ok && !result.skipped).length;
	const skipped = results.filter((result) => result.skipped).length;
	console.log(`${passed}/${results.length} passed, ${skipped} skipped`);
}

// ============================
// Entry point
// ============================

async function main(): Promise<void> {
	const options = parseOptions(process.argv.slice(2));
	if (options.command === "start") {
		const session = await startSession(options);
		console.log(JSON.stringify(session, null, 2));
	} else if (options.command === "stop") {
		await stopSession(options.browser);
		console.log("stopped");
	} else if (options.command === "status") {
		const session = readSession(options.browser);
		console.log(session && (await sessionAlive(session)) ? "live" : "not running");
	} else if (options.command === "scenario") {
		const ok = await runScenarios(options.positional[0] ?? "all", options.browser);
		if (!ok) process.exit(1);
	} else if (options.command) {
		const value = await runSessionCommand(options);
		console.log(typeof value === "string" ? value : JSON.stringify(value, null, 2));
	} else {
		console.log(USAGE);
		process.exit(1);
	}
}

if (import.meta.main) {
	main().catch((error) => {
		console.error(String((error as Error).message ?? error));
		process.exit(1);
	});
}
