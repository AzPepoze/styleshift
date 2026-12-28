import { sleep } from "../helpers/utilities";
import { createNotification } from "../helpers/notifications";
import {
	fetchThemeFromApi,
	installTheme,
	isThemeInstalled,
	saveTheme,
	checkAndUpdateTheme as themeManagerCheckAndUpdate,
	validateOrigin,
} from "./manager";
import { storeEvents } from "./events";
import { postReplyToStore } from "./storeProtocol";
import { logger } from "#shared/logger";
import { storeSubmitUrl } from "./config";

async function handleInstallRequest(e: Event): Promise<void> {
	const detail = (e as CustomEvent).detail;
	if (!detail?.themeId) {
		logger.warn("themeStore", `${storeEvents.install}: Missing required parameters`);
		return;
	}

	logger.info("themeStore", `Install event received: ${detail.themeId}`);
	const success = await installTheme(detail.themeId, detail.themeName || detail.themeId);

	if (success) {
		createNotification({
			icon: "check_circle",
			title: "Theme Installed",
			content: `${detail.themeName || "Theme"} installed.`,
		});
	}

	postReplyToStore(storeEvents.installStatus, { themeId: detail.themeId, isInstalled: success });
}

async function handleSaveRequest(e: Event): Promise<void> {
	const detail = (e as CustomEvent).detail;
	if (!detail?.themeId) {
		logger.warn("themeStore", `${storeEvents.save}: Missing required parameters`);
		return;
	}

	logger.info("themeStore", `Save event received for theme: ${detail.themeId}`);

	const themeData = await fetchThemeFromApi(detail.themeId);
	if (!themeData) {
		logger.error("themeStore", `Failed to fetch theme data for save: ${detail.themeId}`);
		return;
	}

	const success = await saveTheme(detail.themeName || themeData.themeName, themeData);

	if (success) {
		createNotification({
			icon: "save",
			title: "Theme Saved",
			content: `"${detail.themeName || themeData.themeName}" saved to collection.`,
		});
	}
}

async function handleCheckInstallRequest(e: Event): Promise<void> {
	const detail = (e as CustomEvent).detail;
	if (!detail?.themeId) {
		logger.warn("themeStore", `${storeEvents.checkInstall}: Missing required parameters`);
		return;
	}

	logger.info("themeStore", `Check install event: ${detail.themeId}`);
	const isInstalled = await isThemeInstalled(detail.themeId);

	postReplyToStore(storeEvents.installStatus, { themeId: detail.themeId, isInstalled });
}

export async function initWebsiteIntegration(): Promise<void> {
	if (!validateOrigin(window.location.origin)) {
		logger.warn("themeStore", `Rejecting theme events from unauthorized origin: ${window.location.origin}`);
		return;
	}

	logger.info("themeStore", `Website integration initialized for origin: ${window.location.origin}`);

	window.addEventListener(storeEvents.install, handleInstallRequest);
	window.addEventListener(storeEvents.save, handleSaveRequest);
	window.addEventListener(storeEvents.checkInstall, handleCheckInstallRequest);

	window.addEventListener(storeEvents.checkExtension, () => {
		postReplyToStore(storeEvents.ready);
	});

	for (let i = 0; i < 10; i++) {
		postReplyToStore(storeEvents.ready);
		await sleep(100);
	}

	logger.info("themeStore", "Website integration ready");
}

export async function checkAndUpdateTheme(manual: boolean = false): Promise<void> {
	await themeManagerCheckAndUpdate(manual);
}

import { showThemeManager } from "#ui/themes/themeManagerService";

export function openThemeStore() {
	showThemeManager("store");
}

export function openThemeSubmitPage() {
	const url = storeSubmitUrl();
	if (!url) return;
	window.open(url, "_blank", "noopener");
}
