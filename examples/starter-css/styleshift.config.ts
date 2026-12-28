import { defineConfig } from "styleshift";

export default defineConfig({
	id: "starter-css",
	name: "Starter CSS",
	version: "1.0.0",
	description: "A starter pack without code: one checkbox and one color, from data.json.",
	matches: ["https://example.com/*"],
	data: "data.json",
});
