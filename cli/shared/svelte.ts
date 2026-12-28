import { createHash } from "crypto";
import * as path from "path";
import { ROOT } from "./paths";

/**
 * Svelte's style ids start with the project id. Svelte skips a style block whose id is already on the page, so two
 * projects on one page must never share one.
 */
export function createSvelteCompilerOptions(id: string) {
	const getStableSvelteHashInput = (filename: string, name: string, css: string): string => {
		const normalizedFilename = filename.replace(/\\/g, "/").toLowerCase();
		let normalizedPath = normalizedFilename;

		if (path.isAbsolute(filename)) {
			const relativePath = path.relative(ROOT, filename).replace(/\\/g, "/").toLowerCase();
			if (!relativePath.startsWith("..")) normalizedPath = relativePath;
		}

		return `${normalizedPath}|${name}|${css}`;
	};

	return {
		css: "injected" as const,
		cssHash: ({ filename, name, css }: { filename: string; name: string; css: string }) => {
			const seed = getStableSvelteHashInput(filename, name, css);
			const stableHash = createHash("sha256").update(seed).digest("hex").slice(0, 8);
			return `${id}-svelte-${stableHash}`;
		},
	};
}
