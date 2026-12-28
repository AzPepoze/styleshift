import * as esbuild from "esbuild";
import * as fs from "fs-extra";
import * as path from "path";
import { log } from "./shared/logger";
import { ENTRYPOINTS, ROOT, ensureDir } from "./shared/paths";

const FONT_FILES = ["material-icons.woff2"];

/** Bundles the vendor modules the page loads on demand, and copies the icon font. */
export async function buildModules(outDir: string) {
	log.info("Building external modules...");

	const modules = [
		{ name: "jszip", entry: "modules/jszip.js" },
		{ name: "codemirror", entry: "modules/codemirror.js" },
	];

	for (const mod of modules) {
		await esbuild.build({
			entryPoints: [path.join(ENTRYPOINTS, mod.entry)],
			bundle: true,
			format: "esm",
			outfile: path.join(outDir, "modules", `${mod.name}.js`),
			minify: true,
		});
	}

	const fontsDir = path.join(ROOT, "node_modules/material-icons/iconfont");
	const outFontsDir = path.join(outDir, "assets/fonts");
	ensureDir(outFontsDir);
	for (const file of FONT_FILES) {
		fs.copyFileSync(path.join(fontsDir, file), path.join(outFontsDir, file));
		log.success(`Copied ${file} to assets/fonts`);
	}
}
