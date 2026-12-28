import { spawn } from "child_process";
import * as fs from "fs";
import * as path from "path";
import type { ParsedArgs } from "../shared/args";
import { buildExtension } from "../shared/extension-build";
import { log } from "../shared/logger";
import { ROOT, ensureDir, isFrameworkDir } from "../shared/paths";
import { loadProject, type Project } from "../shared/project";
import {
	ESLINT,
	PRETTIER,
	SVELTE_CHECK,
	TSC,
	TSGO,
	isToolInstalled,
	runToolSync,
	toolScript,
	type Tool,
} from "../shared/tools";

// ============================
// Config
// ============================

const CACHE_DIR = path.join(ROOT, "node_modules", ".cache");
const PRETTIER_CACHE = path.join(CACHE_DIR, "prettier", ".prettier-cache");
const ESLINT_CACHE = path.join(CACHE_DIR, "eslint", ".eslintcache");
const TSGO_BUILD_INFO = path.join(CACHE_DIR, "tsgo", "tsconfig.tsbuildinfo");
const TSC_BUILD_INFO = path.join(CACHE_DIR, "tsc", "tsconfig.tsbuildinfo");
const SVELTE_CHECK_ARGS = [
	"--tsconfig",
	"./tsconfig.json",
	"--compiler-warnings",
	"css_unused_selector:error",
	"--incremental",
];

// ============================
// Types
// ============================

type Task = { description: string; tool: Tool; args: string[] };
type TaskResult = { description: string; duration: number; success: boolean };

// ============================
// Helpers
// ============================

const colorEnabled = Boolean(process.stdout.isTTY) && !("NO_COLOR" in process.env);

function colorize(code: number, text: string): string {
	return colorEnabled ? `\x1b[${code}m${text}\x1b[0m` : text;
}

function statusTag(success: boolean): string {
	return success ? colorize(32, "PASS") : colorize(31, "FAIL");
}

function prettierTask(fix: boolean): Task {
	return {
		description: fix ? "Prettier - Auto-formatting code" : "Prettier - Formatting validation",
		tool: PRETTIER,
		args: [fix ? "--write" : "--check", "--cache", "--cache-location", PRETTIER_CACHE, "--log-level", "warn", "."],
	};
}

function eslintTask(fix: boolean): Task {
	return {
		description: fix ? "ESLint - Auto-fixing issues" : "ESLint - Final validation",
		tool: ESLINT,
		args: [...(fix ? ["--fix"] : []), "--cache", "--cache-location", ESLINT_CACHE, "src", "cli"],
	};
}

function svelteCheckTask(hasTsgo: boolean): Task {
	const args = hasTsgo ? [...SVELTE_CHECK_ARGS, "--tsgo"] : SVELTE_CHECK_ARGS;
	return { description: "Svelte-Check - Verifying types & Svelte logic", tool: SVELTE_CHECK, args };
}

/** tsgo (native TypeScript) is several times faster than tsc for the same diagnostics. */
function typeScriptTask(hasTsgo: boolean): Task {
	return {
		description: "TypeScript - Checking for unused variables and parameters",
		tool: hasTsgo ? TSGO : TSC,
		args: [
			"--noEmit",
			"--noUnusedLocals",
			"--noUnusedParameters",
			"--incremental",
			"--tsBuildInfoFile",
			hasTsgo ? TSGO_BUILD_INFO : TSC_BUILD_INFO,
		],
	};
}

function runTask(task: Task): Promise<{ result: TaskResult; output: string }> {
	const startTime = Date.now();
	return new Promise((resolve) => {
		const child = spawn(process.execPath, [toolScript(task.tool), ...task.args], {
			cwd: ROOT,
			stdio: ["ignore", "pipe", "pipe"],
		});
		let output = "";
		child.stdout?.on("data", (data) => (output += data.toString()));
		child.stderr?.on("data", (data) => (output += data.toString()));
		const finish = (success: boolean) => {
			const duration = (Date.now() - startTime) / 1000;
			resolve({ result: { description: task.description, duration, success }, output });
		};
		child.on("close", (code) => finish(code === 0));
		child.on("error", (error) => {
			output += String(error);
			finish(false);
		});
	});
}

async function runTasks(tasks: Task[]): Promise<TaskResult[]> {
	const runs = await Promise.all(tasks.map(runTask));
	for (const { result, output } of runs) {
		if (output.trim()) console.log(`\n--- ${result.description} ---\n${output}`);
		if (!result.success) console.error(`${statusTag(false)} ${result.description} failed`);
	}
	return runs.map((run) => run.result);
}

function printSummary(tasks: Task[], results: TaskResult[]) {
	const byDescription = new Map(results.map((result) => [result.description, result]));
	const rows = tasks.map((task) => {
		const result = byDescription.get(task.description);
		return {
			description: task.description,
			status: result?.success ? "PASS" : "FAIL",
			success: Boolean(result?.success),
			duration: `${(result?.duration ?? 0).toFixed(2)}s`,
		};
	});
	const taskWidth = Math.max("Task".length, ...rows.map((row) => row.description.length));
	const statusWidth = Math.max("Status".length, ...rows.map((row) => row.status.length));
	const durationWidth = Math.max("Duration".length, ...rows.map((row) => row.duration.length));
	const tableWidth = taskWidth + statusWidth + durationWidth + 4;

	console.log("\nSummary");
	console.log("-".repeat(tableWidth));
	console.log(`${"Task".padEnd(taskWidth)}  ${"Status".padEnd(statusWidth)}  ${"Duration".padStart(durationWidth)}`);
	console.log("-".repeat(tableWidth));
	for (const row of rows) {
		const paddedStatus = row.status.padEnd(statusWidth);
		const status = row.success ? colorize(32, paddedStatus) : colorize(31, paddedStatus);
		console.log(`${row.description.padEnd(taskWidth)}  ${status}  ${row.duration.padStart(durationWidth)}`);
	}
	console.log("-".repeat(tableWidth));
}

/** Runs the tasks in parallel, then prints the summary. Throws when one fails. */
async function runPass(tasks: Task[], executed: Task[], results: TaskResult[]) {
	if (tasks.length === 0) return;
	console.log(`\nRunning ${tasks.length} checks in parallel...`);
	executed.push(...tasks);
	const passed = await runTasks(tasks).then((taskResults) => {
		results.push(...taskResults);
		return taskResults.every((result) => result.success);
	});
	if (!passed) throw new Error("Health check failed.");
}

// ============================
// Main logic
// ============================

/** The StyleShift repo: prettier, eslint, svelte-check and tsc. The --fix flag adds auto-fixing. */
async function runFrameworkCheck(flags: Set<string>) {
	const hasFilters = [...flags].some((flag) => flag !== "--fix");
	const shouldRunFix = !hasFilters || flags.has("--fix");
	const shouldRunSvelte = !hasFilters || flags.has("--svelte");
	const shouldRunTsc = !hasFilters || flags.has("--tsc");
	const shouldRunEslint = !hasFilters || flags.has("--eslint");
	const shouldRunPrettier = !hasFilters || flags.has("--prettier");
	const hasTsgo = isToolInstalled(TSGO);

	for (const dir of [PRETTIER_CACHE, ESLINT_CACHE, TSGO_BUILD_INFO, TSC_BUILD_INFO]) ensureDir(path.dirname(dir));
	if (!hasTsgo) log.warn("tsgo not installed, falling back to tsc (run: bun install)");

	const executed: Task[] = [];
	const results: TaskResult[] = [];
	const tasks: Task[] = [];
	if (shouldRunPrettier || shouldRunFix) tasks.push(prettierTask(shouldRunFix));
	if (shouldRunEslint || shouldRunFix) tasks.push(eslintTask(shouldRunFix));
	if (shouldRunSvelte) tasks.push(svelteCheckTask(hasTsgo));
	if (shouldRunTsc) tasks.push(typeScriptTask(hasTsgo));

	try {
		await runPass(tasks, executed, results);
		if (shouldRunFix) {
			const verifyTasks: Task[] = [];
			if (shouldRunPrettier) verifyTasks.push(prettierTask(false));
			if (shouldRunEslint) verifyTasks.push(eslintTask(false));
			await runPass(verifyTasks, executed, results);
		}
	} finally {
		printSummary(executed, results);
	}
}

/** A project: type-check its tsconfig, then build it. */
async function runProjectCheck(project: Project) {
	const tsconfig = path.join(project.dir, "tsconfig.json");
	if (!fs.existsSync(tsconfig)) throw new Error(`No tsconfig.json in ${project.dir}`);
	log.step("Type-checking project...");
	if (runToolSync(TSC, ["--noEmit", "-p", tsconfig], project.dir) !== 0) throw new Error("Type check failed.");
	await buildExtension({ project, isProduction: false });
	log.success(`Check passed for ${project.config.name}`);
}

export async function runCheck(args: ParsedArgs): Promise<void> {
	if (isFrameworkDir(args.projectDir)) return runFrameworkCheck(args.flags);
	return runProjectCheck(await loadProject(args.projectDir));
}
