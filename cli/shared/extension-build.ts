import * as esbuild from "esbuild";
import esbuildSvelte from "esbuild-svelte";
import * as fs from "fs-extra";
import * as path from "path";
import { buildMetadata } from "./metadata-build";
import { buildModules } from "./module-build";
import { log } from "./logger";
import { ENTRYPOINTS, INDEX_FILE, ROOT, SRC, STYLES, ensureDir } from "./paths";
import { scopeNames, scopeNamesPlugin, scopeNamesPreprocessor } from "./scopeNames";
import { createSvelteCompilerOptions } from "./svelte";
import { SASS, runToolSync } from "./tools";
import type { Project } from "./project";

// ============================
// Config
// ============================

const LOADERS = { ".ttf": "file", ".woff": "file", ".woff2": "file", ".eot": "file", ".png": "file" } as const;
const EXTERNALS = ["jszip", "codemirror"];
const FIREFOX_DIR = "firefox";
const CHROMIUM_DIR = "chromium";
const SETTINGS_PAGE_HTML = "setting/styleshift.html";
const CONTENT_SCRIPT_NAME = "styleshift.js";
const CSS_NAME = "style.css";
const BUILD_DIR_NAME = "build";
const TEMP_DIR_NAME = "temp";
const PACK_RUNTIME_ENTRY = path.join(ENTRYPOINTS, "pack-runtime.ts");
const BACKGROUND_ENTRY = "background.ts";
const PACK_BACKGROUND_ENTRY = "background-packs.ts";
const PACK_RUNTIME_DIR_NAME = "runtime";
const PACK_RUNTIME_NAME = "pack-runtime.js";
const USER_SCRIPTS_PERMISSION = "userScripts";
const CHROME_PACK_MIN_VERSION = "133";
const FIREFOX_PACK_MIN_VERSION = "136.0";
/** The engine's own names. The pack runtime keeps them: each pack scopes them when it registers. */
const FRAMEWORK_ID = "styleshift";

// ============================
// Types
// ============================

export type BuildOptions = { project: Project; isProduction: boolean };

// ============================
// Helpers
// ============================

function toPosix(filePath: string): string {
	return filePath.replaceAll("\\", "/");
}

/** A project with a data file gets a generated entry that hands the data to defineExtension. */
function writeDataEntry(project: Project, tempDir: string): string {
	const entryPath = path.join(tempDir, "data-entry.ts");
	const dataPath = toPosix(path.resolve(project.dir, project.config.data ?? ""));
	fs.writeFileSync(
		entryPath,
		[
			`import { defineExtension } from "${toPosix(INDEX_FILE)}";`,
			`import data from "${dataPath}";`,
			`defineExtension(data);`,
			"",
		].join("\n"),
	);
	return entryPath;
}

function projectEntryPath(project: Project, tempDir: string): string {
	if (project.config.entry !== undefined) return path.resolve(project.dir, project.config.entry);
	return writeDataEntry(project, tempDir);
}

/** Writes the content-script wrapper: install the platform first, then load the project entry. */
function writeContentEntry(options: BuildOptions, tempDir: string): string {
	const entryPath = path.join(tempDir, "content-entry.ts");
	const platformModule = toPosix(path.join(SRC, "platform/extension.ts"));
	const projectEntry = toPosix(projectEntryPath(options.project, tempDir));
	fs.writeFileSync(
		entryPath,
		[
			`import { installExtensionPlatform } from "${platformModule}";`,
			`installExtensionPlatform();`,
			`void import("${projectEntry}");`,
			"",
		].join("\n"),
	);
	return entryPath;
}

/** A project with packs gets the background that answers packs; every other project gets the plain one. */
function backgroundEntryPath(project: Project): string {
	const name = project.config.packs === true ? PACK_BACKGROUND_ENTRY : BACKGROUND_ENTRY;
	return path.join(ENTRYPOINTS, name);
}

function commonBuildOptions(options: BuildOptions) {
	const { config } = options.project;
	return {
		bundle: true,
		platform: "browser" as const,
		minify: options.isProduction,
		define: {
			STYLESHIFT_CONFIG: JSON.stringify({
				id: config.id,
				name: config.name,
				store: config.store,
				keepVariables: config.keepVariables,
			}),
		},
	};
}

/** Framework files load with the given id's names: scripts through the plugin, .svelte files before their compile. */
function frameworkPlugins(id: string) {
	return [
		scopeNamesPlugin(id),
		esbuildSvelte({
			compilerOptions: createSvelteCompilerOptions(id),
			preprocess: scopeNamesPreprocessor(id),
		}),
	];
}

async function bundleContentScript(options: BuildOptions, tempDir: string, buildDir: string) {
	await esbuild.build({
		...commonBuildOptions(options),
		entryPoints: [writeContentEntry(options, tempDir)],
		outfile: path.join(buildDir, CONTENT_SCRIPT_NAME),
		format: "iife",
		external: EXTERNALS,
		plugins: frameworkPlugins(options.project.config.id),
		loader: LOADERS,
		assetNames: "assets/[name]",
	});
}

async function bundleBackground(options: BuildOptions, buildDir: string) {
	await esbuild.build({
		...commonBuildOptions(options),
		entryPoints: [backgroundEntryPath(options.project)],
		plugins: frameworkPlugins(options.project.config.id),
		outfile: path.join(buildDir, "background.js"),
	});
}

/** The shared pack runtime: one iife with the whole engine, names left as the framework's own. */
async function bundlePackRuntime(options: BuildOptions, buildDir: string) {
	const runtimeDir = path.join(buildDir, PACK_RUNTIME_DIR_NAME);
	ensureDir(runtimeDir);
	await esbuild.build({
		bundle: true,
		platform: "browser",
		format: "iife",
		minify: options.isProduction,
		entryPoints: [PACK_RUNTIME_ENTRY],
		external: EXTERNALS,
		plugins: frameworkPlugins(FRAMEWORK_ID),
		outfile: path.join(runtimeDir, PACK_RUNTIME_NAME),
	});
}

async function bundleWorkers(options: BuildOptions, buildDir: string) {
	const workers = options.project.config.workers ?? {};
	const workersDir = path.join(buildDir, "workers");
	ensureDir(workersDir);
	for (const [name, entry] of Object.entries(workers)) {
		await esbuild.build({
			...commonBuildOptions(options),
			entryPoints: [path.resolve(options.project.dir, entry)],
			outfile: path.join(workersDir, `${name}.js`),
		});
	}
}

function descriptionField(description: string | undefined): Record<string, string> {
	return description === undefined ? {} : { description };
}

/** Fills the manifest template from the project config. */
function writeManifest(options: BuildOptions, buildDir: string) {
	const { config } = options.project;
	const template = JSON.parse(fs.readFileSync(path.join(ENTRYPOINTS, "manifest.json"), "utf8"));
	const hostPermissions = new Set<string>(template.host_permissions ?? []);
	for (const pattern of config.matches) hostPermissions.add(pattern);

	const manifest = {
		...template,
		name: config.name,
		version: config.version,
		...descriptionField(config.description),
		host_permissions: [...hostPermissions],
		content_scripts: [
			{
				matches: config.matches,
				all_frames: config.allFrames ?? false,
				js: [CONTENT_SCRIPT_NAME],
				css: [CSS_NAME],
				run_at: config.runAt ?? "document_start",
			},
		],
		web_accessible_resources: [
			{
				resources: ["assets/**/*", "modules/*", "workers/*", CONTENT_SCRIPT_NAME, CSS_NAME, "types/metadata.json"],
				matches: config.matches,
			},
		],
		...(config.manifest ?? {}),
	};
	fs.writeFileSync(path.join(buildDir, "manifest.json"), JSON.stringify(manifest, null, "\t"), "utf8");
}

function copyStaticFiles(options: BuildOptions, buildDir: string) {
	const { config } = options.project;
	fs.copySync(ENTRYPOINTS, buildDir, {
		filter: (src) => !src.endsWith(".ts") && !src.endsWith("manifest.json") && !src.includes(`${path.sep}modules`),
	});
	const settingsPage = path.join(buildDir, SETTINGS_PAGE_HTML);
	fs.writeFileSync(settingsPage, fs.readFileSync(settingsPage, "utf8").replaceAll("__PROJECT_NAME__", config.name));
	if (fs.existsSync(path.join(SRC, "assets"))) {
		fs.copySync(path.join(SRC, "assets"), path.join(buildDir, "assets"));
	}
	if (config.assets) {
		fs.copySync(path.resolve(options.project.dir, config.assets), path.join(buildDir, "assets"));
	}
}

/** Copies the framework styles into the temp folder with the project's names, so Sass compiles that copy. */
function copyScopedStyles(options: BuildOptions, tempDir: string): string {
	const scopedDir = path.join(tempDir, "styles");
	fs.copySync(STYLES, scopedDir);
	for (const name of fs.readdirSync(scopedDir).filter((file) => file.endsWith(".scss"))) {
		const filePath = path.join(scopedDir, name);
		fs.writeFileSync(filePath, scopeNames(fs.readFileSync(filePath, "utf8"), options.project.config.id));
	}
	return scopedDir;
}

function buildCss(options: BuildOptions, buildDir: string, tempDir: string) {
	const scopedDir = copyScopedStyles(options, tempDir);
	const status = runToolSync(
		SASS,
		[
			path.join(scopedDir, "setting.scss"),
			path.join(buildDir, CSS_NAME),
			"--style=compressed",
			"--no-source-map",
			`--load-path=${path.join(ROOT, "node_modules")}`,
		],
		ROOT,
	);
	if (status !== 0) throw new Error("CSS build failed");
}

/** What a packs project adds to the manifest: Chromium asks for userScripts, Firefox makes it optional. */
export function withPackPermissions(manifest: Record<string, any>, isFirefox: boolean): Record<string, any> {
	if (!isFirefox) {
		const permissions = [...(manifest.permissions ?? []).filter((item: string) => item !== USER_SCRIPTS_PERMISSION)];
		return {
			...manifest,
			permissions: [...permissions, USER_SCRIPTS_PERMISSION],
			minimum_chrome_version: CHROME_PACK_MIN_VERSION,
		};
	}
	const settings = manifest.browser_specific_settings ?? {};
	return {
		...manifest,
		optional_permissions: [USER_SCRIPTS_PERMISSION],
		browser_specific_settings: {
			...settings,
			gecko: { ...settings.gecko, strict_min_version: FIREFOX_PACK_MIN_VERSION },
		},
	};
}

function rewriteManifest(targetDir: string, update: (manifest: Record<string, any>) => Record<string, any>) {
	const manifestPath = path.join(targetDir, "manifest.json");
	const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
	fs.writeFileSync(manifestPath, JSON.stringify(update(manifest), null, "\t"), "utf8");
}

/** Converts the built folder into one browser target: Firefox gets scripts instead of service_worker. */
function writeBrowserFolder(buildDir: string, targetDir: string, isFirefox: boolean, packs: boolean) {
	fs.emptyDirSync(targetDir);
	fs.copySync(buildDir, targetDir);
	if (packs) rewriteManifest(targetDir, (manifest) => withPackPermissions(manifest, isFirefox));
	if (!isFirefox) return;
	const manifestPath = path.join(targetDir, "manifest.json");
	const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
	if (manifest.background?.service_worker) {
		manifest.background.scripts = [manifest.background.service_worker];
		delete manifest.background.service_worker;
	}
	fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, "\t"), "utf8");
	const cssPath = path.join(targetDir, CSS_NAME);
	if (fs.existsSync(cssPath)) {
		fs.writeFileSync(cssPath, applyFirefoxCss(fs.readFileSync(cssPath, "utf8")), "utf8");
	}
}

function applyFirefoxCss(content: string): string {
	return content
		.replace(/webkit-fill/g, "moz")
		.replace(/-webkit-mask-box/g, "mask")
		.replace(/webkit-slider-runnable-track/g, "moz-range-track")
		.replace(/webkit-slider-thumb/g, "moz-range-thumb")
		.replace(/webkit/g, "moz")
		.replace(/nowrap/g, "pre");
}

// ============================
// Main logic
// ============================

/** Builds one project into <project>/out: a chromium and a firefox folder. */
export async function buildExtension(options: BuildOptions) {
	const { project } = options;
	const buildDir = path.join(project.outDir, BUILD_DIR_NAME);
	const tempDir = path.join(project.outDir, TEMP_DIR_NAME);
	fs.emptyDirSync(project.outDir);
	ensureDir(buildDir);
	ensureDir(tempDir);

	log.step(`Building ${project.config.name}...`);
	copyStaticFiles(options, buildDir);
	buildCss(options, buildDir, tempDir);
	await buildModules(buildDir);
	buildMetadata(buildDir);
	await bundleBackground(options, buildDir);
	await bundleContentScript(options, tempDir, buildDir);
	if (project.config.packs) await bundlePackRuntime(options, buildDir);
	await bundleWorkers(options, buildDir);
	writeManifest(options, buildDir);

	const packs = project.config.packs === true;
	writeBrowserFolder(buildDir, path.join(project.outDir, CHROMIUM_DIR), false, packs);
	writeBrowserFolder(buildDir, path.join(project.outDir, FIREFOX_DIR), true, packs);
	fs.removeSync(tempDir);
	log.success(`Built ${project.config.name} into ${project.outDir}`);
}
