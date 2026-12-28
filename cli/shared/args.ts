import * as path from "path";

// ============================
// Config
// ============================

const PROJECT_FLAG = "--project";

// ============================
// Types
// ============================

export type ParsedArgs = {
	command?: string;
	projectDir: string;
	flags: Set<string>;
};

// ============================
// Main logic
// ============================

function projectValue(argv: string[], index: number): string {
	const value = argv[index + 1];
	if (value === undefined || value.startsWith("--")) throw new Error(`${PROJECT_FLAG} needs a folder`);
	return value;
}

/** Splits the command, the --project folder (default: the current folder) and the other --flags. */
export function parseArgs(argv: string[], cwd: string): ParsedArgs {
	const flags = new Set<string>();
	let command: string | undefined;
	let project: string | undefined;
	for (let index = 0; index < argv.length; index++) {
		const arg = argv[index];
		if (arg === PROJECT_FLAG) {
			project = projectValue(argv, index);
			index++;
		} else if (arg.startsWith("--")) {
			flags.add(arg);
		} else if (command === undefined) {
			command = arg;
		}
	}
	return { command, flags, projectDir: path.resolve(cwd, project ?? ".") };
}
