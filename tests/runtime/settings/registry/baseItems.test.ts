// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, mock, test } from "bun:test";
import { setProject } from "#runtime/project";
import { setPlatform } from "#platform/platform";

setPlatform({ version: "2.0.0" });

const noop = () => {};
mock.module("#ui/highlight/highlight", () => ({ toggleCustomize: noop }));
mock.module("#ui/highlight/quickCustomizeService", () => ({ startQuickCustomize: noop }));
mock.module("#ui/docs/apiReferenceService", () => ({ openApiReference: noop }));
mock.module("#ui/tutorial/tutorialService", () => ({ openTutorialOverlay: noop }));
mock.module("#ui/tutorial/celebrationService", () => ({ playCelebration: noop }));
mock.module("#ui/themes/themeManagerService", () => ({ showThemeManager: noop }));
mock.module("#ui/window/windowFactory", () => ({ showUserConfirmation: async () => false }));
mock.module("#runtime/helpers/extensionHelpers", () => ({
	disableExtension: noop,
	enableExtension: noop,
	openSettingPage: noop,
}));
mock.module("#runtime/theme/storeIntegration", () => ({
	checkAndUpdateTheme: noop,
	openThemeStore: noop,
	openThemeSubmitPage: noop,
}));
mock.module("#runtime/theme/exporter", () => ({ exportThemeWithSelection: noop }));
mock.module("#runtime/theme/importer", () => ({ exportCurrentSettingsObject: noop, importThemeWorkflow: noop }));
mock.module("#runtime/settings/registry/resetSettings", () => ({ resetSettingsToDefaults: noop }));

const { getBaseItems } = await import("#runtime/settings/registry/baseItems");

function buttonIds() {
	return getBaseItems()
		.filter((item) => item.settings)
		.flatMap((category) => category.settings.map((setting) => setting.id));
}

test("with no theme source, no store button or store update setting is listed", () => {
	setProject({ items: [] });
	const ids = buttonIds();
	expect(ids).not.toContain("ExploreThemesButton");
	expect(ids).not.toContain("ShareThemeButton");
	expect(ids).not.toContain("ManualThemeUpdateBtn");
});

test("with a theme source, the store buttons are listed", () => {
	setProject({ items: [], themeSource: { origins: [], previewUrl: noop, fetchTheme: noop, openStore: noop } });
	expect(buttonIds()).toContain("ExploreThemesButton");
});
