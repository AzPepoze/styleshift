import { expect, test } from "bun:test";
import { getSwatchPreview, themeTabs } from "#ui/themes/themeModel";

test("without a theme source the Theme Manager has no store tab", () => {
	expect(themeTabs(false).map((tab) => tab.id)).toEqual(["installed"]);
});

test("with a theme source the Theme Manager has the store tab", () => {
	expect(themeTabs(true).map((tab) => tab.id)).toEqual(["installed", "store"]);
});

test("a save without preview settings gets the neutral swatch", () => {
	expect(getSwatchPreview({})).toEqual({ bgColor: "var(--styleshift-theme-0)", bgImg: "" });
});

test("a save shows its main color and background image when the image mode is on", () => {
	const settings = {
		MainThemeColor: "#112233ff",
		EnableBackground: true,
		BackgroundMode: "Image",
		BackgroundImageUrl: "https://example.test/a.png",
	};
	expect(getSwatchPreview(settings)).toEqual({ bgColor: "#112233", bgImg: "https://example.test/a.png" });
});
