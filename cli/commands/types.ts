import * as path from "path";
import type { ParsedArgs } from "../shared/args";
import { log } from "../shared/logger";
import { ROOT, TYPES_FILE } from "../shared/paths";
import { writeTypes } from "../shared/types-bundle";

// ============================
// Main logic
// ============================

export async function runTypes(args: ParsedArgs): Promise<void> {
	if (path.resolve(args.projectDir) !== ROOT) throw new Error("styleshift types runs in the StyleShift repo only.");
	await writeTypes();
	log.success(`Wrote ${TYPES_FILE}`);
}
