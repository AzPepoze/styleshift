// A main clone has a .git folder. A worktree's .git file points into ".../worktrees/".
// A submodule's .git file points into ".../modules/", and a worktree of a submodule holds both, so "modules" wins.

export function readGitdir(gitfileText) {
	const match = /^gitdir:\s*(.+)$/m.exec(gitfileText);
	return match ? match[1].trim() : "";
}

export function shouldInstallHusky({ isDirectory, gitdir = "" }) {
	if (isDirectory) return true;
	const normalized = gitdir.replaceAll("\\", "/");
	if (normalized.includes("/modules/")) return false;
	return normalized.includes("/worktrees/");
}
