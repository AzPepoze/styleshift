import * as path from "path";
import type { ParsedArgs } from "../shared/args";
import { buildExtension } from "../shared/extension-build";
import { log } from "../shared/logger";
import { writePack } from "../shared/pack-build";
import { loadProject, type Project } from "../shared/project";
import { ensureDir } from "../shared/paths";
import { describePublish, publishPack } from "../shared/publish";
import { zipFolder } from "../shared/release-zip";

// ============================
// Config
// ============================

const RELEASE_DIR_NAME = "release";
const BROWSERS = ["chromium", "firefox"];

// ============================
// Helpers
// ============================

async function zipBrowsers(project: Project): Promise<void> {
	const releaseDir = path.join(project.outDir, RELEASE_DIR_NAME);
	ensureDir(releaseDir);
	for (const browser of BROWSERS) {
		const fileName = `${project.config.id}_${browser}_${project.config.version}.zip`;
		await zipFolder(path.join(project.outDir, browser), path.join(releaseDir, fileName));
	}
}

function publishMessage(project: Project): string {
	return `chore(pack): publish ${project.config.id} ${project.config.version}`;
}

// ============================
// Main logic
// ============================

/** Production build, release zips and the pack file. Publishes the pack only with --publish. */
export async function runRelease(args: ParsedArgs): Promise<void> {
	const project = await loadProject(args.projectDir);
	await buildExtension({ project, isProduction: true });
	await zipBrowsers(project);
	const packFile = await writePack(project);
	if (!args.flags.has("--publish")) {
		log.info(describePublish(project.dir, packFile));
		return;
	}
	const commit = publishPack(project.dir, packFile, publishMessage(project));
	log.success(`Published ${packFile} as commit ${commit}`);
}
