import type { ParsedArgs } from "../shared/args";
import { buildExtension } from "../shared/extension-build";
import { loadProject } from "../shared/project";

// ============================
// Main logic
// ============================

export async function runBuild(args: ParsedArgs): Promise<void> {
	const project = await loadProject(args.projectDir);
	await buildExtension({ project, isProduction: args.flags.has("--production") });
}
