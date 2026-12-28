import * as esbuild from "esbuild";
import * as fs from "fs";
import * as path from "path";
import { compileModule, type PreprocessorGroup } from "svelte/compiler";
import type { Plugin } from "esbuild";
import { SRC } from "./paths";

// ============================
// Config
// ============================

/** The token framework sources use for every engine-owned name. The build replaces it with the project id. */
const RESERVED_TOKEN = /\bstyleshift-(?=[a-z])/g;
const SCRIPT_FILTER = /\.ts$/;
const SVELTE_MODULE = /\.svelte\.ts$/;

// ============================
// Helpers
// ============================

/** Replaces the reserved token with "<id>-" in one source text. */
export function scopeNames(source: string, id: string): string {
	return source.replace(RESERVED_TOKEN, `${id}-`);
}

/** True for files inside the framework's src folder. Project files are never scoped. */
export function isFrameworkFile(filePath: string): boolean {
	const relative = path.relative(SRC, path.resolve(filePath));
	return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

async function compileSvelteModule(source: string, filePath: string): Promise<string> {
	const transpiled = await esbuild.transform(source, { loader: "ts", format: "esm" });
	return compileModule(transpiled.code, { filename: filePath, generate: "client" }).js.code;
}

// ============================
// Main logic
// ============================

/** esbuild plugin: framework .ts files load with the project's names. Rune modules (.svelte.ts) are compiled here. */
export function scopeNamesPlugin(id: string): Plugin {
	return {
		name: "scope-names",
		setup(build) {
			build.onLoad({ filter: SCRIPT_FILTER }, async (args) => {
				if (!isFrameworkFile(args.path)) return undefined;
				const source = scopeNames(fs.readFileSync(args.path, "utf8"), id);
				if (!SVELTE_MODULE.test(args.path)) return { contents: source, loader: "ts" };
				return { contents: await compileSvelteModule(source, args.path), loader: "js" };
			});
		},
	};
}

/** esbuild-svelte preprocess: scopes a whole framework .svelte file (markup, script and style) before the compile. */
export function scopeNamesPreprocessor(id: string): PreprocessorGroup {
	return {
		name: "scope-names",
		markup({ content, filename }) {
			if (!filename || !isFrameworkFile(filename)) return undefined;
			return { code: scopeNames(content, id) };
		},
	};
}
