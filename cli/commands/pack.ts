import type { ParsedArgs } from "../shared/args";
import { log } from "../shared/logger";
import { writePack } from "../shared/pack-build";
import { loadProject } from "../shared/project";

// ============================
// Main logic
// ============================

export async function runPack(args: ParsedArgs): Promise<void> {
	const project = await loadProject(args.projectDir);
	const filePath = await writePack(project);
	log.success(`Wrote pack ${filePath}`);
}
