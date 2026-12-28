// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { execFileSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { PACK_BRANCH, publishPack } from "../../cli/shared/publish";

// Git hooks export GIT_* variables (such as GIT_INDEX_FILE) that would point these test repos at the real one.
const CLEAN_ENV = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));

let root: string;
let work: string;
let bare: string;

function git(dir: string, args: string[]): string {
	return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", env: CLEAN_ENV }).trim();
}

function writePack(name: string, content: string): string {
	const file = path.join(root, name);
	fs.writeFileSync(file, content);
	return file;
}

beforeAll(() => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), "styleshift-publish-"));
	work = path.join(root, "project");
	bare = path.join(root, "remote.git");
	fs.mkdirSync(work);
	execFileSync("git", ["init", "-q", "-b", "main", work], { env: CLEAN_ENV });
	git(work, ["config", "user.name", "Test"]);
	git(work, ["config", "user.email", "test@example.invalid"]);
	fs.writeFileSync(path.join(work, "README.md"), "project\n");
	git(work, ["add", "README.md"]);
	git(work, ["commit", "-q", "-m", "chore: initial"]);
	execFileSync("git", ["init", "-q", "--bare", bare], { env: CLEAN_ENV });
	git(work, ["remote", "add", "origin", bare]);
	git(work, ["push", "-q", "origin", "main"]);
});

afterAll(() => {
	fs.rmSync(root, { recursive: true, force: true });
});

test("publishPack puts one file in one commit on the pack branch, and keeps the working tree", () => {
	const before = {
		status: git(work, ["status", "--porcelain"]),
		index: git(work, ["ls-files", "-s"]),
		head: git(work, ["rev-parse", "HEAD"]),
	};

	publishPack(work, writePack("first.json", '{"v":1}\n'), "chore(pack): publish starter 1.0.0");
	const second = publishPack(work, writePack("second.json", '{"v":2}\n'), "chore(pack): publish starter 1.0.1");

	const branch = `refs/heads/${PACK_BRANCH}`;
	expect(git(bare, ["rev-list", "--count", branch])).toBe("1");
	expect(git(bare, ["rev-parse", branch])).toBe(second);
	expect(git(bare, ["ls-tree", "--name-only", branch])).toBe("styleshift.pack.json");
	expect(git(bare, ["show", `${branch}:styleshift.pack.json`])).toBe('{"v":2}');

	expect(git(work, ["status", "--porcelain"])).toBe(before.status);
	expect(git(work, ["ls-files", "-s"])).toBe(before.index);
	expect(git(work, ["rev-parse", "HEAD"])).toBe(before.head);
	expect(git(work, ["branch", "--show-current"])).toBe("main");
});
