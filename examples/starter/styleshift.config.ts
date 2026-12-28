import { defineConfig } from "styleshift";

export default defineConfig({
	id: "starter",
	name: "Starter",
	version: "1.0.0",
	description: "A starter project: one checkbox, one color and one button.",
	matches: ["https://example.com/*"],
	entry: "src/index.ts",
});
