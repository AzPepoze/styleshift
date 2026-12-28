import { defineConfig } from "#api/config";

export default defineConfig({
	id: "styleshift",
	name: "StyleShift",
	version: "1.0.0",
	matches: ["<all_urls>"],
	entry: "src/index.ts",
	packs: true,
});
