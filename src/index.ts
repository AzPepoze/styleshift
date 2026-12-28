// Public API for a StyleShift project. A project imports only from this file.

export { defineConfig } from "./api/config";
export { parsePack } from "./api/pack";
export type { PackData, PackItem, StyleShiftPack } from "./api/pack";
export { defineExtension, startExtension } from "./api/extension";
export type {
	ExtensionDefinition,
	ProjectHooks,
	ProjectTutorial,
	StoreConfig,
	StyleShiftConfig,
	ThemeSource,
} from "./api/types";
export type { Save, SavePreset, SaveSettings } from "./runtime/theme/saves";
export type * from "./runtime/settings/types/styleshiftTypes";
export { getRootValue, getFromStorage, saveToStorage } from "./runtime/storage/manager";
export { attachBehaviorToSetting, triggerSettingUpdate } from "./runtime/settings/engine/functions";
export { getSettingById } from "./runtime/settings/registry/items";
export { logger } from "#shared/logger";
export { createError, createNotification, createSuccess, createWarning } from "./runtime/helpers/notifications";
export { showAlert, showSelection, showUserConfirmation, showUserPrompt } from "#ui/window/windowFactory";
export { getDocumentBody, getDocumentHead, waitForElement } from "./runtime/helpers/domHelpers";
export { sleep } from "./runtime/helpers/utilities";
export { localStorageUtil } from "./runtime/helpers/localStorage";
