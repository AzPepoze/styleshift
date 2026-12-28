import { readFileSync, statSync } from "node:fs";
import { readGitdir, shouldInstallHusky } from "./install-decision.mjs";

function dotGitState() {
	const stat = statSync(".git", { throwIfNoEntry: false });
	if (!stat) return { isDirectory: false, gitdir: "" };
	if (stat.isDirectory()) return { isDirectory: true, gitdir: "" };
	return { isDirectory: false, gitdir: readGitdir(readFileSync(".git", "utf8")) };
}

if (shouldInstallHusky(dotGitState())) {
	const { default: husky } = await import("husky");
	husky();
}
