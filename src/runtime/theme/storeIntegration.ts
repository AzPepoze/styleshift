import { sleep } from "../helpers/utilities";
import { createNotification } from "../helpers/notifications";
import { installStoreItem, isStoreItemInstalled, validateOrigin } from "./manager";
import { storeEvents } from "./events";
import { postReplyToStore } from "./storeProtocol";
import { logger } from "#shared/logger";
import { showUserConfirmation } from "#ui/window/windowFactory";
import { showThemeManager } from "#ui/themes/themeManagerService";
import { removedScriptsMessage } from "#ui/themes/themeModel";

// ============================
// Helpers
// ============================

function themeNameOf(detail: { themeId: string; themeName?: string }): string {
	return detail.themeName || detail.themeId;
}

// ============================
// Main logic
// ============================

async function handleInstallRequest(e: Event): Promise<void> {
	const detail = (e as CustomEvent).detail;
	if (!detail?.themeId) {
		logger.warn("themeStore", `${storeEvents.install}: Missing required parameters`);
		return;
	}

	logger.info("themeStore", `Install event received: ${detail.themeId}`);
	const name = themeNameOf(detail);
	const confirmed = await showUserConfirmation(`Install "${name}"?`, "Install Theme");
	const result = confirmed ? await installStoreItem(detail.themeId) : null;

	if (result) {
		createNotification({
			icon: "check_circle",
			title: "Theme Installed",
			content: removedScriptsMessage(name, result.removedScriptFields),
		});
	}
	postReplyToStore(storeEvents.installStatus, { themeId: detail.themeId, isInstalled: result !== null });
}

async function handleSaveRequest(e: Event): Promise<void> {
	const detail = (e as CustomEvent).detail;
	if (!detail?.themeId) {
		logger.warn("themeStore", `${storeEvents.save}: Missing required parameters`);
		return;
	}

	logger.info("themeStore", `Save event received for store item: ${detail.themeId}`);
	const name = themeNameOf(detail);
	const confirmed = await showUserConfirmation(`Save as "${name}"?`, "Save theme");
	if (!confirmed) return;

	const result = await installStoreItem(detail.themeId);
	if (result) {
		createNotification({ icon: "save", title: "Theme Saved", content: `"${result.save.name}" saved to collection.` });
	}
}

async function handleCheckInstallRequest(e: Event): Promise<void> {
	const detail = (e as CustomEvent).detail;
	if (!detail?.themeId) {
		logger.warn("themeStore", `${storeEvents.checkInstall}: Missing required parameters`);
		return;
	}

	logger.info("themeStore", `Check install event: ${detail.themeId}`);
	const isInstalled = await isStoreItemInstalled(detail.themeId);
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

export { checkAndUpdateTheme } from "./manager";

export function openThemeStore() {
	showThemeManager("store");
}
