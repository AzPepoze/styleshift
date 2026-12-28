// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { readGitdir, shouldInstallHusky } from "../../.husky/install-decision.mjs";

test("a main clone with a .git folder installs husky", () => {
	expect(shouldInstallHusky({ isDirectory: true })).toBe(true);
});

test("a worktree of the main clone installs husky", () => {
	expect(shouldInstallHusky({ isDirectory: false, gitdir: "/home/dev/styleshift/.git/worktrees/feature" })).toBe(true);
});

test("a submodule does not install husky", () => {
	expect(shouldInstallHusky({ isDirectory: false, gitdir: "/home/dev/app/.git/modules/styleshift" })).toBe(false);
});

test("a worktree of a submodule counts as a submodule", () => {
	expect(
		shouldInstallHusky({ isDirectory: false, gitdir: "/home/dev/app/.git/modules/styleshift/worktrees/feature" }),
	).toBe(false);
});

test("Windows separators are read the same way", () => {
	expect(shouldInstallHusky({ isDirectory: false, gitdir: "C:\\app\\.git\\modules\\styleshift" })).toBe(false);
	expect(shouldInstallHusky({ isDirectory: false, gitdir: "C:\\repo\\.git\\worktrees\\x" })).toBe(true);
});

test("a .git file with no known folder installs nothing", () => {
	expect(shouldInstallHusky({ isDirectory: false, gitdir: "/somewhere/else" })).toBe(false);
});

test("readGitdir reads the gitdir line of a .git file", () => {
	expect(readGitdir("gitdir: /repo/.git/worktrees/x\n")).toBe("/repo/.git/worktrees/x");
	expect(readGitdir("")).toBe("");
});
