import * as fs from "fs";
import * as path from "path";

// ============================
// Config
// ============================

export const ROOT = path.resolve(import.meta.dir, "../..");
export const SRC = path.join(ROOT, "src");
export const INDEX_FILE = path.join(SRC, "index.ts");
export const ENTRYPOINTS = path.join(SRC, "entrypoints");
export const STYLES = path.join(SRC, "styles");
export const TYPES_FILE = path.join(ROOT, "types", "index.d.ts");
export const CONFIG_FILE_NAME = "styleshift.config.ts";
export const OUT_DIR_NAME = "out";

// ============================
// Helpers
// ============================

export function ensureDir(dir: string) {
	fs.mkdirSync(dir, { recursive: true });
}

export function isFrameworkDir(dir: string): boolean {
	return path.resolve(dir) === ROOT;
}

/** Folder of an installed package: the first node_modules, walking up from fromDir, that holds it. */
export function packageDir(packageName: string, fromDir: string = ROOT): string {
	let dir = path.resolve(fromDir);
	for (;;) {
		const candidate = path.join(dir, "node_modules", packageName);
		if (fs.existsSync(path.join(candidate, "package.json"))) return candidate;
		const parent = path.dirname(dir);
		if (parent === dir) throw new Error(`Package ${packageName} was not found from ${fromDir}`);
		dir = parent;
	}
}

export function readPackageJson(dir: string): Record<string, any> {
	return JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
}
