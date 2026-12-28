import { createError, createNotification } from "../runtime/helpers/notifications";
import { getDocumentBody, getDocumentHead, rearrangeSelector } from "../runtime/helpers/domHelpers";
import { disableExtension, enableExtension, toggleDeveloperMode } from "../runtime/helpers/extensionHelpers";
import { isInSettingsPage } from "../runtime/helpers/context";
import { checkAndShowUpdateNotification } from "../runtime/helpers/versionUpdate";
import { getPlatform } from "../platform/platform";
import { getProject, setProject } from "../runtime/project";
import { isExtensionReady, markExtensionReady, styleshiftContainer } from "../runtime/lifecycle";
import {
	attachBehaviorToSetting,
	initializeAllActiveSettings,
	reactivateAllSettings,
	registerSettingListener,
} from "../runtime/settings/engine/functions";
import {
	getAllStyleShiftItems,
	getAllStyleShiftSettings,
	updateStyleShiftItems,
} from "../runtime/settings/registry/items";
import { createStylesheetHolder, injectMaterialIconsStyles } from "../runtime/settings/stylesheet/styleSheet";
import { type Category } from "../runtime/settings/types/styleshiftTypes";
import {
	initializeDefaultAddOnItems,
	performStorageGarbageCollection,
	populateMissingDefaultSettings,
} from "../runtime/storage/maintenance";
import { getRootValue, initializeStorageConnection, persistCachedDataToStorage } from "../runtime/storage/manager";
import { logger } from "#shared/logger";
import { toggleCustomize } from "#ui/highlight/highlight";
import { syncAllThemes } from "#ui/themes/theme";
import { extensionSettingsUi, extensionSettingsUiPromise } from "#ui/window/extensionSettings";
import { updateAllUiComponents } from "#ui/window/windowFactory";
import { projectKeepVariables, projectName } from "../runtime/names";
import { STYLESHIFT_PROJECT_ID } from "../runtime/theme/projectId";
import { assertVariableNames } from "./config";
import { sleep } from "../runtime/helpers/utilities";
import type { AppCommand } from "../platform/commands";
import type { ExtensionDefinition } from "./types";

// ============================
// Helpers
// ============================

function normalizeSelectors(): void {
	for (const item of getAllStyleShiftItems()) {
		const category = item as Category;
		if (category.selector) {
			category.selector = rearrangeSelector(category.selector);
		}
	}
}

function checkVariableNames(): void {
	const { items, addOnItems = [], developerItems = [] } = getProject();
	assertVariableNames(STYLESHIFT_PROJECT_ID, [...items, ...addOnItems, ...developerItems], projectKeepVariables);
}

async function initializeSettings(): Promise<void> {
	const allSettings = await getAllStyleShiftSettings();
	for (const setting of allSettings) {
		if (setting.id !== "Themes") {
			attachBehaviorToSetting(setting);
		}
	}
	initializeAllActiveSettings();
}

async function runBeforeStart(): Promise<boolean> {
	const beforeStart = getProject().hooks?.beforeStart;
	if (!beforeStart) return true;
	return (await beforeStart()) !== false;
}

async function handleAppCommand(command: AppCommand): Promise<void> {
	switch (command) {
		case "toggle_enable":
			if (await getRootValue("enableExtension")) {
				disableExtension();
			} else {
				enableExtension();
			}
			break;
		case "toggle_dev_mode":
			await toggleDeveloperMode();
			break;
		case "toggle_customize":
			if (!isInSettingsPage()) toggleCustomize();
			break;
		case "toggle_settings":
			await openSettingsFromCommand();
			break;
	}
}

async function openSettingsFromCommand(): Promise<void> {
	if (!isExtensionReady) {
		const waitNotification = await createNotification({
			icon: "hourglass_empty",
			title: `${projectName} is initializing...`,
			timeout: -1,
		});
		while (!isExtensionReady) await sleep(100);
		waitNotification.close();
	}
	await extensionSettingsUiPromise;
	extensionSettingsUi.toggle();
}

function registerDeveloperModeNotice(): void {
	registerSettingListener(
		"developerMode",
		async (isDev) => {
			await createNotification({
				icon: isDev ? "mode_edit" : "edit_off",
				title: isDev ? "Developer Mode Enabled" : "Developer Mode Disabled",
				timeout: 3000,
			});
			updateAllUiComponents();
		},
		false,
	);
}

function registerThemeListeners(): void {
	registerSettingListener("EnableAppLightTheme", syncAllThemes, true);
	registerSettingListener("EnableSettingsBackgroundBlur", syncAllThemes, true);
	registerSettingListener("SettingsBackgroundBlurAmount", syncAllThemes, true);
	registerDeveloperModeNotice();
}

function listenForVisibilityChanges(): void {
	document.addEventListener("visibilitychange", async () => {
		if (document.visibilityState !== "visible" || !getPlatform().isActive()) return;
		logger.info("lifecycle", "Visibility changed to visible, reloading settings...");
		await initializeStorageConnection();
		await updateStyleShiftItems();
		await reactivateAllSettings();
		updateAllUiComponents();
	});
}

// ============================
// Main logic
// ============================

/** Boots the project on the page. Called by defineExtension(). */
async function bootExtension(): Promise<void> {
	await initializeStorageConnection();
	await initializeDefaultAddOnItems();
	await getDocumentHead();

	setTimeout(async () => {
		(await getDocumentBody()).append(styleshiftContainer);
	}, 1);

	await createStylesheetHolder();
	await injectMaterialIconsStyles();
	checkVariableNames();
	await updateStyleShiftItems();
	await populateMissingDefaultSettings();
	if (!(await runBeforeStart())) return;

	await checkAndShowUpdateNotification();
	registerThemeListeners();

	await initializeSettings();
	await performStorageGarbageCollection();
	normalizeSelectors();
	await persistCachedDataToStorage();

	await extensionSettingsUiPromise;
	if (isInSettingsPage()) {
		extensionSettingsUi.createUi();
	}

	markExtensionReady();
	logger.info("lifecycle", `${projectName} bootstrap complete.`);
	listenForVisibilityChanges();
	getPlatform().onCommand((command) => void handleAppCommand(command));

	if (!isInSettingsPage()) {
		await getProject().hooks?.onReady?.();
	}
}

/** Starts the project boot and reports a failure as an error notification. */
export async function startExtension(): Promise<void> {
	try {
		await bootExtension();
	} catch (error) {
		createError(error).then((notification) => {
			notification.setTitle(`${projectName} - Bootstrap Failure`);
		});
	}
}

/** Declares the project and starts it on the page. Call once from the project entry. */
export function defineExtension(definition: ExtensionDefinition): void {
	setProject(definition);
	void startExtension();
}
