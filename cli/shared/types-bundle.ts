import { generateDtsBundle } from "dts-bundle-generator";
import * as fs from "fs";
import * as path from "path";
import { INDEX_FILE, ROOT, TYPES_FILE, ensureDir } from "./paths";

// ============================
// Helpers
// ============================

/** Formats the bundle with the repo's Prettier config. Loaded here only, so the CLI does not need Prettier to start. */
async function formatTypes(text: string): Promise<string> {
	const prettier = await import("prettier");
	const config = (await prettier.resolveConfig(TYPES_FILE)) ?? {};
	return prettier.format(text, { ...config, filepath: TYPES_FILE });
}

// ============================
// Main logic
// ============================

/** One self-contained .d.ts for src/index.ts: local files are inlined, svelte and chrome types stay referenced. */
export async function bundleTypes(): Promise<string> {
	const [text] = generateDtsBundle([{ filePath: INDEX_FILE, output: { noBanner: true, sortNodes: true } }], {
		preferredConfigPath: path.join(ROOT, "tsconfig.json"),
	});
	return formatTypes(text);
}

export async function writeTypes(): Promise<void> {
	ensureDir(path.dirname(TYPES_FILE));
	fs.writeFileSync(TYPES_FILE, await bundleTypes(), "utf8");
}

export async function isTypesCurrent(): Promise<boolean> {
	return fs.existsSync(TYPES_FILE) && fs.readFileSync(TYPES_FILE, "utf8") === (await bundleTypes());
}
