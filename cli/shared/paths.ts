import * as path from "path";
import * as fs from "fs";

export const ROOT = path.resolve(import.meta.dir, "../..");
export const SRC = path.join(ROOT, "src");
export const ENTRYPOINTS = path.join(SRC, "entrypoints");
export const STYLES = path.join(SRC, "styles");

export function ensureDir(dir: string) {
	fs.mkdirSync(dir, { recursive: true });
}

export function getBinaryPath(binaryName: string): string {
	const binPath = path.join(ROOT, "node_modules/.bin", binaryName);
	if (fs.existsSync(binPath)) return binPath;
	return binaryName;
}
