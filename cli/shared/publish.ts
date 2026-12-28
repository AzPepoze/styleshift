import { execFileSync } from "child_process";
import { PACK_FILE_NAME } from "./pack-build";

// ============================
// Config
// ============================

export const PACK_BRANCH = "styleshift-pack";
const FILE_MODE = "100644";
const ORIGIN = "origin";

// ============================
// Helpers
// ============================

/** Git sets GIT_* variables when it runs hooks. They would point these commands at another repository, so they are dropped. */
function environmentWithoutGitVariables(): NodeJS.ProcessEnv {
	return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
}

function git(dir: string, args: string[], input?: string): string {
	const output = execFileSync("git", ["-C", dir, ...args], {
		encoding: "utf8",
		input,
		stdio: ["pipe", "pipe", "pipe"],
		env: environmentWithoutGitVariables(),
	});
	return output.trim();
}

// ============================
// Main logic
// ============================

export function describePublish(dir: string, packFile: string): string {
	const origin = git(dir, ["remote", "get-url", ORIGIN]);
	return `Would publish ${packFile} as the only file of one new commit on branch ${PACK_BRANCH} of ${origin} (force push of that branch only). Nothing else changes.`;
}

/** Makes one parentless commit holding only the pack file. Plumbing only: the working tree, index and current branch stay as they are. */
export function createPackCommit(dir: string, packFile: string, message: string): string {
	const blob = git(dir, ["hash-object", "-w", packFile]);
	const tree = git(dir, ["mktree"], `${FILE_MODE} blob ${blob}\t${PACK_FILE_NAME}\n`);
	return git(dir, ["commit-tree", tree, "-m", message]);
}

/** Force-pushes the new commit to the pack branch of origin, and to no other ref. */
export function publishPack(dir: string, packFile: string, message: string): string {
	const commit = createPackCommit(dir, packFile, message);
	git(dir, ["push", "--force", ORIGIN, `${commit}:refs/heads/${PACK_BRANCH}`]);
	return commit;
}
