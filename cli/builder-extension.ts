import { spawnSync } from "child_process";
import * as esbuild from "esbuild";
import esbuildSvelte from "esbuild-svelte";
import * as fs from "fs-extra";
import * as path from "path";
import { buildMetadata } from "./builder-metadata";
import { buildModules } from "./builder-modules";
import { log } from "./shared/logger";
import { ENTRYPOINTS, ROOT, SRC, STYLES, ensureDir, getBinaryPath } from "./shared/paths";
import { scopeNames, scopeNamesPlugin, scopeNamesPreprocessor } from "./shared/scopeNames";
import { createSvelteCompilerOptions } from "./shared/svelte";
import type { StyleShiftConfig } from "../src/api/types";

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

// ============================
// Helpers
// ============================

export type BuildOptions = { projectDir: string; config: StyleShiftConfig; isProduction: boolean };

function outRoot(projectDir: string): string {
	return path.join(projectDir, "out");
}

/** Writes the content-script wrapper: install the platform first, then load the project entry. */
function writeContentEntry(options: BuildOptions, tempDir: string): string {
	const entryPath = path.join(tempDir, "content-entry.ts");
	const platformModule = path.join(SRC, "platform/extension.ts").replaceAll("\\", "/");
	const projectEntry = path.resolve(options.projectDir, options.config.entry).replaceAll("\\", "/");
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

function commonBuildOptions(options: BuildOptions) {
	return {
		bundle: true,
		platform: "browser" as const,
		minify: options.isProduction,
		define: {
			STYLESHIFT_CONFIG: JSON.stringify({
				id: options.config.id,
				name: options.config.name,
				store: options.config.store,
			}),
		},
	};
}

/** Framework files load with the project's names: scripts through the plugin, .svelte files before their compile. */
function frameworkPlugins(options: BuildOptions) {
	return [
		scopeNamesPlugin(options.config.id),
		esbuildSvelte({
			compilerOptions: createSvelteCompilerOptions(),
			preprocess: scopeNamesPreprocessor(options.config.id),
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
		plugins: frameworkPlugins(options),
		loader: LOADERS,
		assetNames: "assets/[name]",
	});
}

async function bundleBackground(options: BuildOptions, buildDir: string) {
	await esbuild.build({
		...commonBuildOptions(options),
		entryPoints: [path.join(ENTRYPOINTS, "background.ts")],
		plugins: frameworkPlugins(options),
		outfile: path.join(buildDir, "background.js"),
	});
}

async function bundleWorkers(options: BuildOptions, buildDir: string) {
	const workers = options.config.workers ?? {};
	const workersDir = path.join(buildDir, "workers");
	ensureDir(workersDir);
	for (const [name, entry] of Object.entries(workers)) {
		await esbuild.build({
			...commonBuildOptions(options),
			entryPoints: [path.resolve(options.projectDir, entry)],
			outfile: path.join(workersDir, `${name}.js`),
		});
	}
}

/** Fills the manifest template from the project config. */
function writeManifest(options: BuildOptions, buildDir: string) {
	const { config } = options;
	const template = JSON.parse(fs.readFileSync(path.join(ENTRYPOINTS, "manifest.json"), "utf8"));
	const hostPermissions = new Set<string>(template.host_permissions ?? []);
	const matchPatterns = config.matches;
	for (const pattern of matchPatterns) hostPermissions.add(pattern);

	const manifest = {
		...template,
		name: config.name,
		version: config.version,
		host_permissions: [...hostPermissions],
		content_scripts: [
			{
				matches: matchPatterns,
				all_frames: config.allFrames ?? false,
				js: [CONTENT_SCRIPT_NAME],
				css: [CSS_NAME],
				run_at: config.runAt ?? "document_start",
			},
		],
		web_accessible_resources: [
			{
				resources: ["assets/**/*", "modules/*", "workers/*", CONTENT_SCRIPT_NAME, CSS_NAME],
				matches: matchPatterns,
			},
		],
		...(config.manifest ?? {}),
	};
	fs.writeFileSync(path.join(buildDir, "manifest.json"), JSON.stringify(manifest, null, "\t"), "utf8");
}

function copyStaticFiles(options: BuildOptions, buildDir: string) {
	fs.copySync(ENTRYPOINTS, buildDir, {
		filter: (src) => !src.endsWith(".ts") && !src.endsWith("manifest.json") && !src.includes(`${path.sep}modules`),
	});
	const settingsPage = path.join(buildDir, SETTINGS_PAGE_HTML);
	fs.writeFileSync(
		settingsPage,
		fs.readFileSync(settingsPage, "utf8").replaceAll("__PROJECT_NAME__", options.config.name),
	);
	if (fs.existsSync(path.join(SRC, "assets"))) {
		fs.copySync(path.join(SRC, "assets"), path.join(buildDir, "assets"));
	}
	if (options.config.assets) {
		fs.copySync(path.resolve(options.projectDir, options.config.assets), path.join(buildDir, "assets"));
	}
}

/** Copies the framework styles into the temp folder with the project's names, so Sass compiles that copy. */
function copyScopedStyles(options: BuildOptions, tempDir: string): string {
	const scopedDir = path.join(tempDir, "styles");
	fs.copySync(STYLES, scopedDir);
	for (const name of fs.readdirSync(scopedDir).filter((file) => file.endsWith(".scss"))) {
		const filePath = path.join(scopedDir, name);
		fs.writeFileSync(filePath, scopeNames(fs.readFileSync(filePath, "utf8"), options.config.id));
	}
	return scopedDir;
}

async function buildCss(options: BuildOptions, buildDir: string, tempDir: string) {
	const scopedDir = copyScopedStyles(options, tempDir);
	const result = spawnSync(
		getBinaryPath("sass"),
		[
			path.join(scopedDir, "setting.scss"),
			path.join(buildDir, CSS_NAME),
			"--style=compressed",
			"--no-source-map",
			`--load-path=${path.join(ROOT, "node_modules")}`,
		],
		{ stdio: "inherit", shell: true, cwd: ROOT },
	);
	if (result.status !== 0) throw new Error("CSS build failed");
}

/** Converts the built folder into one browser target: Firefox gets scripts instead of service_worker. */
function writeBrowserFolder(buildDir: string, targetDir: string, isFirefox: boolean) {
	fs.emptyDirSync(targetDir);
	fs.copySync(buildDir, targetDir);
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

/** Builds one project into <projectDir>/out: a chromium and a firefox folder. */
export async function buildExtension(options: BuildOptions) {
	const out = outRoot(options.projectDir);
	const buildDir = path.join(out, "build");
	const tempDir = path.join(out, "temp");
	fs.emptyDirSync(out);
	ensureDir(buildDir);
	ensureDir(tempDir);

	log.step(`Building ${options.config.name}...`);
	copyStaticFiles(options, buildDir);
	await buildCss(options, buildDir, tempDir);
	await buildModules(buildDir);
	buildMetadata(buildDir);
	await bundleBackground(options, buildDir);
	await bundleContentScript(options, tempDir, buildDir);
	await bundleWorkers(options, buildDir);
	writeManifest(options, buildDir);

	writeBrowserFolder(buildDir, path.join(out, CHROMIUM_DIR), false);
	writeBrowserFolder(buildDir, path.join(out, FIREFOX_DIR), true);
	fs.removeSync(tempDir);
	log.success(`Built ${options.config.name} into ${out}`);
}
