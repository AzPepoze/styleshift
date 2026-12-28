// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, mock, test } from "bun:test";

mock.module("#runtime/theme/storeIntegration", () => ({
	initWebsiteIntegration: () => {},
	checkAndUpdateTheme: () => {},
	openThemeStore: () => {},
	openThemeSubmitPage: () => {},
}));
const { setProject } = await import("#runtime/project");
const { getThemeSource } = await import("#runtime/theme/themeSource");

const STORE = {
	origins: ["https://store.example"],
	api: "https://store.example/api",
	url: "https://store.example",
	discover: "https://store.example/discover",
	submit: "https://store.example/submit",
};

test("without a store config and without a themeSource there is no theme source", () => {
	setProject({ items: [] });
	expect(getThemeSource()).toBeNull();
});

test("a store config gives the default theme source when the definition has none", () => {
	setProject({ items: [] });
	globalThis.STYLESHIFT_CONFIG.store = STORE;
	try {
		const source = getThemeSource();
		expect(source).not.toBeNull();
		expect(source.origins).toEqual(STORE.origins);
		expect(source.themeUrl("abc")).toBe("https://store.example/themes/abc");
		expect(source.previewUrl("abc")).toBe("https://store.example/preview?id=abc");
	} finally {
		delete globalThis.STYLESHIFT_CONFIG.store;
	}
});

test("the definition's own themeSource wins over the store default", () => {
	const own = { origins: [], previewUrl: () => "", fetchTheme: async () => null, openStore: () => {} };
	setProject({ items: [], themeSource: own });
	globalThis.STYLESHIFT_CONFIG.store = STORE;
	try {
		expect(getThemeSource()).toBe(own);
	} finally {
		delete globalThis.STYLESHIFT_CONFIG.store;
	}
});
