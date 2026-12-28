import * as esbuild from "esbuild";
import esbuildSvelte from "esbuild-svelte";
import * as fs from "fs";
import * as path from "path";
import type { Plugin } from "esbuild";
import { PACK_FORMAT, PACK_RUNTIME_GLOBAL, parsePack, type StyleShiftPack } from "../../src/api/pack";
import { assertVariableNames } from "../../src/api/config";
import { listValueExports } from "./exports";
import { INDEX_FILE, ROOT, ensureDir, readPackageJson } from "./paths";
import type { StyleShiftConfig } from "../../src/api/types";
import type { Project } from "./project";
import { createSvelteCompilerOptions } from "./svelte";

// ============================
// Config
// ============================

const PACKAGE_SPECIFIER = /^styleshift$/;
const RUNTIME_NAMESPACE = "styleshift-runtime";
const PACK_DIR_NAME = "pack";
export const PACK_FILE_NAME = "styleshift.pack.json";
const WORKERS_ERROR = "Packs can't use workers yet. Build a standalone extension instead.";

// ============================
// Helpers
// ============================

export function packFilePath(project: Project): string {
	return path.join(project.outDir, PACK_DIR_NAME, PACK_FILE_NAME);
}

/** The pack's copy of the runtime API: each export reads the same name from the runtime the installer provides. */
export function buildRuntimeShim(names: string[]): string {
	const lines = [`const runtime = globalThis.${PACK_RUNTIME_GLOBAL};`];
	for (const name of names) lines.push(`export const ${name} = runtime.${name};`);
	return `${lines.join("\n")}\n`;
}

function packRuntimePlugin(): Plugin {
	return {
		name: "styleshift-pack-runtime",
		setup(build) {
			build.onResolve({ filter: PACKAGE_SPECIFIER }, (args) => ({ path: args.path, namespace: RUNTIME_NAMESPACE }));
			build.onLoad({ filter: /.*/, namespace: RUNTIME_NAMESPACE }, () => ({
				contents: buildRuntimeShim(listValueExports(INDEX_FILE)),
				loader: "js",
			}));
		},
	};
}

/** Readable iife bundle of the project entry. Framework source is never included: the package import is the shim. */
async function bundleCode(project: Project): Promise<string> {
	const result = await esbuild.build({
		entryPoints: [path.resolve(project.dir, project.config.entry ?? "")],
		bundle: true,
		write: false,
		format: "iife",
		platform: "browser",
		minify: false,
		logLevel: "silent",
		plugins: [packRuntimePlugin(), esbuildSvelte({ compilerOptions: createSvelteCompilerOptions(project.config.id) })],
	});
	return result.outputFiles[0].text;
}

function runtimeRange(): string {
	const major = readPackageJson(ROOT).version.split(".")[0];
	return `^${major}.0.0`;
}

function descriptionField(description: string | undefined): Record<string, string> {
	return description === undefined ? {} : { description };
}

function assetDataUri(filePath: string): string {
	const mime = Bun.file(filePath).type;
	return `data:${mime};base64,${fs.readFileSync(filePath).toString("base64")}`;
}

/** Every file under the assets folder, keyed by its path with "/" separators. */
export function readAssets(assetsDir: string): Record<string, string> {
	const assets: Record<string, string> = {};
	for (const relative of fs.readdirSync(assetsDir, { recursive: true }) as string[]) {
		const filePath = path.join(assetsDir, relative);
		if (fs.statSync(filePath).isFile()) assets[relative.split(path.sep).join("/")] = assetDataUri(filePath);
	}
	return assets;
}

function keepVariablesField(config: StyleShiftConfig): Record<string, string[]> {
	return config.keepVariables === undefined ? {} : { keepVariables: config.keepVariables };
}

function packHeader(project: Project) {
	const { config } = project;
	return {
		format: PACK_FORMAT,
		id: config.id,
		name: config.name,
		version: config.version,
		runtime: runtimeRange(),
		matches: config.matches,
		runAt: config.runAt ?? "document_start",
		allFrames: config.allFrames ?? false,
		...descriptionField(config.description),
		...keepVariablesField(config),
	};
}

async function packContent(project: Project) {
	if (project.config.entry !== undefined) return { code: await bundleCode(project) };
	return { data: project.data };
}

function assetsField(project: Project) {
	if (project.config.assets === undefined) return {};
	return { assets: readAssets(path.resolve(project.dir, project.config.assets)) };
}

// ============================
// Main logic
// ============================

/** A pack without code keeps its data's explicit variable names to the project prefix or the kept names. */
function assertDataVariableNames(project: Project): void {
	if (project.data === undefined) return;
	assertVariableNames(project.config.id, project.data.items, project.config.keepVariables);
}

/** Builds the pack object for a project and checks it against the pack format. */
export async function buildPack(project: Project): Promise<StyleShiftPack> {
	if (project.config.workers !== undefined) throw new Error(WORKERS_ERROR);
	assertDataVariableNames(project);
	const pack = { ...packHeader(project), ...(await packContent(project)), ...assetsField(project) };
	return parsePack(pack);
}

/** Writes <project>/out/pack/styleshift.pack.json and returns its path. */
export async function writePack(project: Project): Promise<string> {
	const pack = await buildPack(project);
	const filePath = packFilePath(project);
	ensureDir(path.dirname(filePath));
	fs.writeFileSync(filePath, `${JSON.stringify(pack, null, "\t")}\n`, "utf8");
	return filePath;
}
