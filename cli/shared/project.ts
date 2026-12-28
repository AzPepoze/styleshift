import * as esbuild from "esbuild";
import * as fs from "fs";
import * as path from "path";
import type { Plugin } from "esbuild";
import { parsePackData, type PackData } from "../../src/api/pack";
import type { StyleShiftConfig } from "../../src/api/types";
import { CONFIG_FILE_NAME, OUT_DIR_NAME, SRC, ensureDir, isFrameworkDir } from "./paths";

// ============================
// Config
// ============================

const PACKAGE_SPECIFIER = /^styleshift$/;
const CONFIG_BUNDLE_NAME = "styleshift.config.mjs";
const CONFIG_MODULE = path.join(SRC, "api", "config.ts");

// ============================
// Types
// ============================

export type Project = {
	dir: string;
	outDir: string;
	config: StyleShiftConfig;
	data?: PackData;
	isFramework: boolean;
};

// ============================
// Helpers
// ============================

/** Points the config's import of the package at the config module, so the config never loads the whole runtime. */
function configAliasPlugin(): Plugin {
	return {
		name: "styleshift-config-alias",
		setup(build) {
			build.onResolve({ filter: PACKAGE_SPECIFIER }, () => ({ path: CONFIG_MODULE }));
		},
	};
}

async function bundleConfig(configFile: string): Promise<string> {
	const result = await esbuild.build({
		entryPoints: [configFile],
		bundle: true,
		write: false,
		format: "esm",
		platform: "node",
		logLevel: "silent",
		plugins: [configAliasPlugin()],
	});
	return result.outputFiles[0].text;
}

async function importConfig(dir: string, outDir: string): Promise<StyleShiftConfig> {
	const configFile = path.join(dir, CONFIG_FILE_NAME);
	if (!fs.existsSync(configFile)) throw new Error(`No ${CONFIG_FILE_NAME} in ${dir}`);
	ensureDir(outDir);
	const bundlePath = path.join(outDir, CONFIG_BUNDLE_NAME);
	fs.writeFileSync(bundlePath, await bundleConfig(configFile));
	try {
		const module = await import(bundlePath);
		return module.default as StyleShiftConfig;
	} finally {
		fs.rmSync(bundlePath, { force: true });
	}
}

function readData(dir: string, config: StyleShiftConfig): PackData | undefined {
	if (config.data === undefined) return undefined;
	const raw = JSON.parse(fs.readFileSync(path.resolve(dir, config.data), "utf8"));
	return parsePackData(raw, "data");
}

// ============================
// Main logic
// ============================

/** Loads a project folder: its config, its data file (when the config uses one), and whether it is the styleshift repo itself. */
export async function loadProject(dir: string): Promise<Project> {
	const outDir = path.join(dir, OUT_DIR_NAME);
	const config = await importConfig(dir, outDir);
	return {
		dir,
		outDir,
		config,
		data: readData(dir, config),
		isFramework: isFrameworkDir(dir),
	};
}
