import * as path from "path";
import { buildExtension } from "./builder-extension";
import { log } from "./shared/logger";
import type { StyleShiftConfig } from "../src/api/types";

// ============================
// Config
// ============================

const PROJECT_FLAG = "--project";
const CONFIG_FILE_NAME = "styleshift.config.ts";

// ============================
// Helpers
// ============================

/** Reads the value after --project, or uses the current directory. */
export function readProjectDir(args: string[]): string {
	const index = args.indexOf(PROJECT_FLAG);
	const value = index === -1 ? undefined : args[index + 1];
	return path.resolve(value ?? process.cwd());
}

async function loadConfig(projectDir: string): Promise<StyleShiftConfig> {
	const configPath = path.join(projectDir, CONFIG_FILE_NAME);
	const module = await import(configPath);
	return module.default as StyleShiftConfig;
}

// ============================
// Entry point
// ============================

async function main() {
	const args = process.argv.slice(2);
	const projectDir = readProjectDir(args);
	const isProduction = args.includes("--production");
	const config = await loadConfig(projectDir);
	await buildExtension({ projectDir, config, isProduction });
}

main().catch((error) => {
	log.error("Build failed", error?.message ?? error);
	process.exit(1);
});
