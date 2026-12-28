import { disableExtension, enableExtension, openSettingPage } from "../../helpers/extensionHelpers";
import { checkAndUpdateTheme } from "../../theme/storeIntegration";
import { getThemeSource } from "../../theme/themeSource";
import { exportThemeWithSelection } from "../../theme/exporter";
import { exportCurrentSettingsObject, importThemeWorkflow } from "../../theme/importer";
import { getAddOnItems } from "./items";
import { resetSettingsToDefaults } from "./resetSettings";
import { getPlatform } from "../../../platform/platform";
import { projectName } from "../../names";
import { type Category, type SeparateCategory } from "../types/styleshiftTypes";
import { toggleCustomize } from "#ui/highlight/highlight";
import { startQuickCustomize } from "#ui/highlight/quickCustomizeService";
import { openApiReference } from "#ui/docs/apiReferenceService";
import { openTutorialOverlay } from "#ui/tutorial/tutorialService";
import { playCelebration } from "#ui/tutorial/celebrationService";
import { showThemeManager } from "#ui/themes/themeManagerService";

// ============================
// Config
// ============================

const CELEBRATE_LABEL = "Yay!";

// ============================
// Helpers
// ============================

function extensionInfoCategory(): SeparateCategory | Category {
	return {
		category: { icon: "extension", label: projectName },
		settings: [
			{
				type: "subText",
				text: `Version ${getPlatform().version}`,
				fontSize: 14,
				align: "left",
			},
		],
	};
}

function storeButtons(): Category["settings"] {
	const source = getThemeSource();
	if (!source) return [];
	return [
		{
			clickFunction: () => source.openStore(),
			color: "#ff6d6d",
			description: `Discover and download themes from the ${projectName} store.`,
			fontSize: 15,
			id: "ExploreThemesButton",
			name: "Explore Themes",
			align: "left",
			type: "button",
			icon: "storefront",
		},
		{
			clickFunction: () => source.openSubmit?.(),
			type: "button",
			id: "ShareThemeButton",
			name: "Share Your Theme",
			description: `Submit your current setup to the ${projectName} store and share it with everyone.`,
			fontSize: 15,
			color: "#ffb020",
			align: "left",
			icon: "ios_share",
		},
	];
}

function storeUpdateSettings(): Category["settings"] {
	if (!getThemeSource()) return [];
	return [
		{
			id: "AutoUpdateTheme",
			name: "Auto Update Themes",
			description: `Automatically updates installed themes from the ${projectName} store when an update is available.`,
			type: "checkbox",
			value: true,
		},
		{
			id: "ManualThemeUpdateBtn",
			name: "Check for Updates",
			description: "Manually check if an update is available for your currently active theme.",
			clickFunction: () => checkAndUpdateTheme(true),
			type: "button",
			color: "#3eadad",
			align: "center",
		},
	];
}

// ============================
// Main logic
// ============================

function quickPaletteCategory(): Category {
	return {
		category: { icon: "settings_input_component", label: "Quick palette" },
		rainbow: true,
		layout: "grid",
		settings: [
			{
				clickFunction: showThemeManager,
				color: "#7f5db7",
				description: "Browse and manage your collection of saved themes with live previews.",
				fontSize: 15,
				id: "OpenThemeManagerButton",
				name: "Themes",
				align: "left",
				type: "button",
				icon: "collections",
			},
			...storeButtons(),
			{
				clickFunction: startQuickCustomize,
				type: "button",
				id: "StyleShiftQuickCustomize",
				name: "Quick Customize",
				description: "Pick any element and create a custom style instantly.",
				fontSize: 15,
				color: "#e45eff",
				align: "left",
				icon: "auto_fix_high",
			},
			{
				clickFunction: toggleCustomize,
				type: "button",
				id: "StyleShiftToggleCustomize",
				name: "Customize Elements",
				description: "Toggle element selection mode.",
				fontSize: 15,
				color: "#3eadad",
				align: "left",
				icon: "highlight_alt",
			},
			{
				clickFunction: openTutorialOverlay,
				type: "button",
				id: "StyleShiftTutorialButton",
				name: "Tutorial",
				description: `Learn how ${projectName} works.`,
				fontSize: 15,
				color: "#ffb020",
				align: "left",
				icon: "school",
			},
			{
				id: "ApiReferenceButton",
				name: "API Reference",
				description: "Browse every built-in function and setting kind with copyable examples.",
				type: "button",
				color: "#2196f3",
				fontSize: 15,
				clickFunction: openApiReference,
				align: "center",
				icon: "menu_book",
			},
			{
				clickFunction: () =>
					playCelebration({ title: CELEBRATE_LABEL, message: CELEBRATE_LABEL, yayLabel: CELEBRATE_LABEL }),
				type: "button",
				id: "StyleShiftCelebrate",
				name: CELEBRATE_LABEL,
				description: "Fire the confetti cannons, just for fun.",
				fontSize: 15,
				color: "#8b7cf6",
				align: "left",
				icon: "celebration",
			},
			{
				clickFunction: openSettingPage,
				color: "#646464ff",
				description: "Opens the full-page settings dashboard in a new tab.",
				fontSize: 15,
				id: "OpenDashboardButton",
				name: "Full Settings Page",
				align: "left",
				type: "button",
				icon: "display_settings",
			},
		],
	};
}

function extensionSettingsCategory(): Category {
	return {
		category: { icon: "settings", label: "Extension settings" },
		settings: [
			{
				id: "enableExtension",
				name: "Enable Extension",
				type: "checkbox",
				value: true,
				disableFunction: disableExtension,
				enableFunction: enableExtension,
			},
			{
				id: "enableRealtimeExtension",
				name: "Realtime Updating",
				description: "Instantly applies visual changes as you move sliders or pick colors.",
				type: "checkbox",
				value: true,
			},
			{
				id: "developerMode",
				name: "Developer Mode",
				description: "Enables advanced features and detailed logging for developers.",
				type: "checkbox",
				value: false,
			},
			...storeUpdateSettings(),
			{
				type: "checkbox",
				id: "EnableSettingsBackgroundBlur",
				name: "Glass UI",
				description: "Applies a frosted-glass blur effect to the background of this settings window.",
				value: false,
			},
			{
				type: "numberSlide",
				id: "SettingsBackgroundBlurAmount",
				name: "Glass Intensity",
				description: "Adjusts the strength of the background blur for the settings menu.",
				value: 40,
				min: 0,
				max: 50,
				step: 1,
				varCss: "--styleshift-setting-bg-blur-amount",
				require: { EnableSettingsBackgroundBlur: true },
			},
			{
				id: "ResetSettingsButton",
				name: "Reset settings",
				description: "Restore every setting to the project's defaults.",
				clickFunction: resetSettingsToDefaults,
				type: "button",
				color: "#e60005ff",
				align: "center",
			},
			{
				id: "KeyboardShortcuts",
				name: "Keyboard Shortcuts",
				description: "View all available keyboard shortcuts for quick access.",
				type: "keyboardShortcuts",
			},
		],
	};
}

function importExportCategory(): Category {
	return {
		category: { icon: "swap_vert", label: "Import or export theme" },
		settings: [
			{
				clickFunction: async function () {
					const currentSettings = await exportCurrentSettingsObject();
					const addOnItems = getAddOnItems();
					await exportThemeWithSelection("current", "Current Settings", { currentSettings, addOnItems });
				},
				color: "#1932ffff",
				description: "Copies your current theme and settings as a text code to your clipboard.",
				fontSize: 15,
				icon: "file_upload",
				id: "ExportDataButton",
				name: "Export Data",
				align: "center",
				type: "button",
			},
			{
				clickFunction: async function () {
					await importThemeWorkflow();
				},
				color: "#1932ffff",
				description: `Import one or more ${projectName} themes from pasted JSON, JSON files, or ZIP files.`,
				fontSize: 15,
				icon: "download",
				id: "ImportDataButton",
				name: "Import Data",
				align: "center",
				type: "button",
			},
		],
	};
}

export function getBaseItems(): (Category | SeparateCategory)[] {
	return [
		{ isHeader: true, label: "Extension" },
		extensionInfoCategory(),
		quickPaletteCategory(),
		extensionSettingsCategory(),
		importExportCategory(),
	];
}
