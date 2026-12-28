import { spawn, spawnSync } from "child_process";
import * as path from "path";
import { ROOT, packageDir, readPackageJson } from "./paths";

// ============================
// Types
// ============================

/** A command-line tool shipped by an npm package, run with Bun from its bin file. */
export type Tool = { packageName: string; binName: string };

export const PRETTIER: Tool = { packageName: "prettier", binName: "prettier" };
export const ESLINT: Tool = { packageName: "eslint", binName: "eslint" };
export const SVELTE_CHECK: Tool = { packageName: "svelte-check", binName: "svelte-check" };
export const TSGO: Tool = { packageName: "@typescript/native-preview", binName: "tsgo" };
export const TSC: Tool = { packageName: "typescript", binName: "tsc" };
export const SASS: Tool = { packageName: "sass", binName: "sass" };
export const WEB_EXT: Tool = { packageName: "web-ext", binName: "web-ext" };

// ============================
// Main logic
// ============================

/** Path of a tool's bin file. The package is found from fromDir (default: the framework), so a project can supply its own copy. */
export function toolScript(tool: Tool, fromDir: string = ROOT): string {
	const dir = packageDir(tool.packageName, fromDir);
	const bin = readPackageJson(dir).bin;
	const relativePath = typeof bin === "string" ? bin : bin?.[tool.binName];
	if (!relativePath) throw new Error(`${tool.packageName} has no bin named ${tool.binName}`);
	return path.join(dir, relativePath);
}

export function isToolInstalled(tool: Tool, fromDir: string = ROOT): boolean {
	try {
		toolScript(tool, fromDir);
		return true;
	} catch {
		return false;
	}
}

function toolArgs(script: string, args: string[]): string[] {
	return [script, ...args];
}

export function runToolSync(tool: Tool, args: string[], cwd: string): number {
	const result = spawnSync(process.execPath, toolArgs(toolScript(tool), args), { cwd, stdio: "inherit" });
	return result.status ?? 1;
}

/** Starts a tool as a child process. Its output goes to the terminal. */
export function startTool(tool: Tool, args: string[], cwd: string, fromDir: string = ROOT) {
	return spawn(process.execPath, toolArgs(toolScript(tool, fromDir), args), { cwd, stdio: "inherit" });
}
