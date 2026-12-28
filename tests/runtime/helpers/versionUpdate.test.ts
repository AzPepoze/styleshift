// @ts-nocheck
import { afterAll, beforeEach, expect, mock, test } from "bun:test";

const defaultSetting = { currentSettings: { ControlPanelTextColor: "#111111" } };
const PRESET_THEMES = [
	{ themeId: "preset-sample", themeName: "Sample", currentSettings: { ControlPanelTextColor: "#222222" } },
];

const data = {};
const notifications = [];
let persistenceFails = false;

mock.module("#runtime/storage/manager", () => ({
	wipeAllExtensionStorage: async () => {},
	getUserSetting: async () => {},
	saveAddOnStyleShiftItems: async () => {},
	initializeStorageConnection: async () => {},
	suppressStoragePersistence: async () => {},
	ALLOWED_STORAGE_KEYS: ["currentSettings", "addOnItems"],
	cachedStorageData: data,
	EXTERNAL_STORAGE_KEYS: [],
	getFromStorage: async (key) => data[key] ?? null,
	getRootValue: async (key) => data[key],
	saveRootValue: async (key, value) => {
		if (persistenceFails) throw new Error("Storage unavailable");
		data[key] = value;
		return true;
	},
	saveUserSetting: async (key, value) => {
		data.currentSettings[key] = value;
		data.activeTheme = "custom";
		return true;
	},
	persistCachedDataToStorage: async () => true,
	saveToStorage: async () => true,
}));
mock.module("#runtime/settings/registry/items", () => ({
	getStyleShiftItems: () => {},
	getAddOnItems: () => {},
	getBuiltInItems: () => {},
	getAddOnSettings: () => {},
	getAllStyleShiftItems: () => {},
	getAllStyleShiftCategoriesOnly: () => {},
	getAllStyleShiftSettings: () => {},
	findExistSettings: () => {},
	getSettingCategory: () => {},
	findExistCategory: () => {},
	updateStyleShiftItems: () => {},
	getSettingById: () => {},
	findAddOnCategory: () => {},
	addSettingToCategory: () => {},
	removeSetting: () => {},
	addCategory: () => {},
	removeCategory: () => {},
	getSettingsList: () => ({}),
}));
mock.module("#runtime/helpers/notifications", () => ({
	createError: async () => {},
	createWarning: async () => {},
	createSuccess: async () => {},
	createNotification: async (notification) => notifications.push(notification),
}));
mock.module("#platform/platform", () => ({ getPlatform: () => ({ version: "2.0.0" }), setPlatform: () => {} }));
const { setProject } = await import("#runtime/project");
setProject({ items: [], presets: PRESET_THEMES, defaults: defaultSetting.currentSettings });
mock.module("#shared/logger", () => ({ logger: { debug() {}, info() {}, warn() {}, error() {} } }));

const { checkAndShowUpdateNotification } = await import("#runtime/helpers/versionUpdate");

beforeEach(() => {
	for (const key of Object.keys(data)) delete data[key];
	Object.assign(data, {
		lastSeenVersion: "1.0.0",
		currentSettings: { ControlPanelTextColor: "#9c80eaff" },
	});
	notifications.length = 0;
	persistenceFails = false;
});
afterAll(() => mock.restore());

test("first launch records the version without an update notification", async () => {
	delete data.lastSeenVersion;
	await checkAndShowUpdateNotification();

	expect(data.lastSeenVersion).toBe("2.0.0");
	expect(notifications).toEqual([]);
});
