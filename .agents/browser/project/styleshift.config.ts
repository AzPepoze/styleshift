import { defineConfig } from "#api/config";

export default defineConfig({
	id: "styleshift-test",
	name: "StyleShift Test",
	version: "1.0.0",
	matches: ["<all_urls>"],
	entry: "src/index.ts",
});
