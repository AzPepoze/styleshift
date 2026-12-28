#!/usr/bin/env bun
import { parseArgs, type ParsedArgs } from "./shared/args";
import { HELP_TEXT } from "./shared/help";
import { log } from "./shared/logger";
import { runBuild } from "./commands/build";
import { runCheck } from "./commands/check";
import { runDev } from "./commands/dev";
import { runPack } from "./commands/pack";
import { runRelease } from "./commands/release";
import { runTypes } from "./commands/types";

// ============================
// Config
// ============================

const COMMANDS = new Map<string, (args: ParsedArgs) => Promise<void>>([
	["dev", runDev],
	["build", runBuild],
	["pack", runPack],
	["check", runCheck],
	["release", runRelease],
	["types", runTypes],
]);

// ============================
// Helpers
// ============================

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

// ============================
// Entry point
// ============================

async function main() {
	const args = parseArgs(process.argv.slice(2), process.cwd());
	if (args.command === undefined || args.flags.has("--help")) {
		console.log(HELP_TEXT);
		return;
	}
	const run = COMMANDS.get(args.command);
	if (!run) throw new Error(`Unknown command "${args.command}". Run styleshift --help.`);
	await run(args);
}

main().catch((error) => {
	log.error(errorText(error));
	process.exit(1);
});
