// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterAll, expect, test } from "bun:test";
import { buildPack } from "../../cli/shared/pack-build";
import { loadProject } from "../../cli/shared/project";
import { ROOT } from "../../cli/shared/paths";
import { checkPack } from "../../src/manager/check";

const EXAMPLES_DIR = path.join(ROOT, "examples");
const DANGER = "danger";
const copies = [];

afterAll(() => {
	for (const copy of copies) fs.rmSync(copy, { recursive: true, force: true });
});

/** Copies an example to a temp folder, so loading its config never writes into the repo. */
function copyExample(name) {
	const copy = fs.mkdtempSync(path.join(os.tmpdir(), `styleshift-${name}-`));
	copies.push(copy);
	fs.cpSync(path.join(EXAMPLES_DIR, name), copy, { recursive: true });
	return copy;
}

async function examplePack(name) {
	return buildPack(await loadProject(copyExample(name)));
}

test("the built starter pack has code and no danger finding", async () => {
	const pack = await examplePack("starter");
	expect(pack.code.length).toBeGreaterThan(0);
	const dangers = checkPack(pack).filter((item) => item.severity === DANGER);
	expect(dangers).toEqual([]);
});

test("the built starter-css pack has data and no danger finding", async () => {
	const pack = await examplePack("starter-css");
	expect(pack.data).toBeDefined();
	const dangers = checkPack(pack).filter((item) => item.severity === DANGER);
	expect(dangers).toEqual([]);
});
