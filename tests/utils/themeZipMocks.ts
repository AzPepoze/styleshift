// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { mock } from "bun:test";
import JSZip from "jszip";

export const downloadedFiles: { name: string; blob: Blob }[] = [];

const noop = () => {};

const VALUE_EXPORTS = {
	cachedStorageData: {},
	EXTERNAL_STORAGE_KEYS: [],
	ALLOWED_STORAGE_KEYS: ["currentSettings", "addOnItems"],
	jszipInstance: JSZip,
	codemirrorInstance: undefined,
	globalMetadataCache: [],
	isDevModulesLoaded: false,
	hasAttemptedDevModuleLoad: false,
	activeSettingsState: new Map(),
	settingUpdateHandlers: new Map(),
	notificationContainerReady: Promise.resolve(null),
	DEFAULT_ANIMATION_DURATION_MS: 0,
	logger: { debug: noop, info: noop, warn: noop, error: noop },
	setLoggerConfig: noop,
};

/** Every named export of each real module, so a mock never hides an export another test file imports. */
const MODULE_EXPORTS = {
	"#runtime/execution/controller": [
		"saveAndRefreshAll",
		"saveItems",
		"synchronizeAvailableFunctions",
		"fetchGlobalFunction",
		"executeScriptString",
		"executeSettingScript",
		"isDevModulesLoaded",
		"hasAttemptedDevModuleLoad",
		"jszipInstance",
		"codemirrorInstance",
		"globalMetadataCache",
		"loadMetadata",
		"loadJSZip",
		"loadCodeMirror",
		"initializeDeveloperEnvironment",
		"loadWorker",
	],
	"#runtime/storage/manager": [
		"cachedStorageData",
		"suppressStoragePersistence",
		"EXTERNAL_STORAGE_KEYS",
		"initializeStorageConnection",
		"saveRootValue",
		"saveUserSetting",
		"saveToStorage",
		"persistCachedDataToStorage",
		"getRootValue",
		"getUserSetting",
		"getFromStorage",
		"wipeAllExtensionStorage",
	],
	"#runtime/helpers/dialogs": [
		"showUserConfirmationPrompt",
		"enterTextPrompt",
		"enterPrompt",
		"chooseSelection",
		"alertPrompt",
	],
	"#runtime/helpers/extensionHelpers": [
		"copyToClipboard",
		"downloadFile",
		"getFile",
		"getFiles",
		"dynamicAppend",
		"dynamicGetElement",
		"openSettingPage",
		"enableExtension",
		"disableExtension",
		"loadStyleShiftValue",
		"saveStyleShiftValue",
		"createStyleShiftSettingUi",
		"toggleDeveloperMode",
		"playCelebration",
		"stopCelebration",
	],
	"#runtime/helpers/notifications": ["createNotification", "createError", "createWarning", "createSuccess"],
	"#runtime/theme/manager": [
		"validateOrigin",
		"deleteThemeFromStorage",
		"fetchThemeFromApi",
		"saveTheme",
		"applyTheme",
		"updateTheme",
		"recordThemeDownload",
		"installTheme",
		"deleteTheme",
		"isThemeInstalled",
		"checkAndUpdateTheme",
	],
	"#runtime/settings/engine/functions": [
		"activeSettingsState",
		"settingUpdateHandlers",
		"deactivateSetting",
		"deactivateAllActiveSettings",
		"reactivateAllSettings",
		"attachBehaviorToSetting",
		"migrateSettingRuntimeState",
		"triggerSettingUpdate",
		"triggerSettingsUpdateBatch",
	],
	"#runtime/settings/registry/items": [
		"getStyleShiftItems",
		"getAddOnItems",
		"getBuiltInItems",
		"getAddOnSettings",
		"getAllStyleShiftItems",
		"getAllStyleShiftCategoriesOnly",
		"getAllStyleShiftSettings",
		"findExistSettings",
		"getSettingCategory",
		"findExistCategory",
		"updateStyleShiftItems",
		"getSettingsList",
		"getSettingById",
		"findAddOnCategory",
		"addSettingToCategory",
		"removeSetting",
		"addCategory",
		"removeCategory",
	],
	"#ui/window/windowFactory": [
		"createStyleShiftWindow",
		"notificationContainerReady",
		"DEFAULT_ANIMATION_DURATION_MS",
		"playUiAnimation",
		"triggerWindowShowAnimation",
		"triggerWindowHideAnimation",
		"showUserConfirmation",
		"showSelection",
		"showUserPrompt",
		"updateAllUiComponents",
		"showAlert",
	],
	"#shared/logger": ["setLoggerConfig", "logger"],
};

/** Overrides for the exports the ZIP code calls; every other export is a no-op or an empty value. */
const OVERRIDES = {
	"#runtime/execution/controller": { loadJSZip: async () => {}, saveAndRefreshAll: noop },
	"#runtime/storage/manager": {
		persistCachedDataToStorage: async () => true,
		saveRootValue: async () => true,
		saveUserSetting: async () => true,
		suppressStoragePersistence: noop,
		getRootValue: async () => null,
	},
	"#runtime/helpers/dialogs": {
		alertPrompt: async () => {},
		chooseSelection: async () => null,
		enterPrompt: async () => null,
		enterTextPrompt: async () => null,
	},
	"#runtime/helpers/extensionHelpers": {
		copyToClipboard: noop,
		downloadFile: (blob, name) => downloadedFiles.push({ name, blob }),
		getFile: async () => null,
		getFiles: async () => [],
	},
	"#runtime/helpers/notifications": {
		createError: async () => ({ setTitle: noop }),
		createNotification: async () => ({ setIcon: noop, setTitle: noop, setContent: noop, close: noop }),
		createWarning: noop,
	},
	"#runtime/theme/manager": { applyTheme: async () => {}, saveTheme: async () => true },
	"#runtime/settings/engine/functions": { triggerSettingsUpdateBatch: async () => {} },
	"#runtime/settings/registry/items": { updateStyleShiftItems: async () => {} },
	"#ui/window/windowFactory": {
		showUserConfirmation: async () => true,
		showSelection: async () => null,
		showUserPrompt: async () => null,
	},
	"#shared/logger": {},
};

function stubExports(modulePath) {
	const stubs = Object.fromEntries(MODULE_EXPORTS[modulePath].map((name) => [name, VALUE_EXPORTS[name] ?? noop]));
	return { ...stubs, ...OVERRIDES[modulePath] };
}

/** Replaces the browser-only modules that the theme ZIP code reaches, so the real ZIP code runs under Bun. */
export function installThemeZipMocks() {
	for (const modulePath of Object.keys(MODULE_EXPORTS)) {
		const exportsForModule = stubExports(modulePath);
		mock.module(modulePath, () => exportsForModule);
	}
}
