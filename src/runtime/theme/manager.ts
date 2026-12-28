import { getRootValue, saveRootValue } from "../storage/manager";
import { storeApiUrl, storeOrigins } from "./config";
import { importPresetToSettings } from "./importer";
import { normalizeStoreThemePayload } from "./parser";
import { logger } from "#shared/logger";
import { showUserConfirmation } from "#ui/window/windowFactory";

export type Theme = {
	themeId: string;
	themeName: string;
	ownerId?: string;
	currentSettings?: { [key: string]: string | number | boolean };
	addOnItems?: any[];
	images?: string[];
	coverImage?: string;
	downloads?: number;
	rating?: number | null;
	ratingCount?: number;
};

function createThemeObject(id: string, name: string, data: any): Theme {
	return {
		themeId: id,
		themeName: name,
		currentSettings: data.currentSettings,
		addOnItems: data.addOnItems,
		images: data.images,
		coverImage: data.coverImage,
		ownerId: data.ownerId,
		downloads: data.downloads,
		rating: data.rating,
		ratingCount: data.ratingCount,
	};
}

async function confirmAction(message: string, title: string, cancelLog?: string): Promise<boolean> {
	const confirmed = await showUserConfirmation(message, title);
	if (!confirmed && cancelLog) {
		logger.info("themeManager", cancelLog);
	}
	return confirmed;
}

declare const IS_DEV: boolean;

export function validateOrigin(origin: string): boolean {
	const isLocalDev =
		(typeof IS_DEV !== "undefined" ? IS_DEV : false) &&
		(origin.startsWith("http://localhost:") || origin.startsWith("http://127.0.0.1:"));
	const isAllowed = isLocalDev || storeOrigins().includes(origin);
	if (!isAllowed) {
		logger.warn("themeManager", `Unauthorized origin attempted theme operation: ${origin}`);
	}
	return isAllowed;
}

/** Writes an installed theme into this project's own storage and makes it the active theme. */
export async function applyThemeToStorage(themeId: string, themeName: string, themeData: any): Promise<void> {
	const themes = (await getRootValue("themes")) || [];
	const themeList: Theme[] = Array.isArray(themes) ? themes : [];
	const index = themeList.findIndex((t: Theme) => t.themeId === themeId);
	const updatedTheme = createThemeObject(themeId, themeName, themeData);

	if (index > -1) themeList[index] = updatedTheme;
	else themeList.push(updatedTheme);

	await saveRootValue("themes", themeList, true);
	await saveRootValue("activeTheme", themeId, true);

	if (themeData.currentSettings) {
		const currentSettings = (await getRootValue("currentSettings")) || {};
		await saveRootValue("currentSettings", { ...currentSettings, ...themeData.currentSettings }, true);
	}

	if (themeData.addOnItems) {
		await saveRootValue("addOnItems", themeData.addOnItems, true);
	}

	logger.info("themeManager", `Theme applied to storage: ${themeName}`);
}

export async function deleteThemeFromStorage(themeId: string): Promise<void> {
	const themes = (await getRootValue("themes")) || [];
	if (!Array.isArray(themes)) {
		logger.warn("themeManager", "themes storage is not an array, resetting");
		await saveRootValue("themes", [], true);
		return;
	}

	const updatedThemes = themes.filter((t: Theme) => t.themeId !== themeId);
	await saveRootValue("themes", updatedThemes, true);
	logger.info("themeManager", `Theme removed from registry: ${themeId}`);
}

export async function fetchThemeFromApi(themeId: string): Promise<Theme | null> {
	try {
		const res = await fetch(`${storeApiUrl()}/themes/${themeId}`);
		if (!res.ok) return null;

		const data = await res.json();
		if (!data?.settings) return null;

		const theme = normalizeStoreThemePayload(data, themeId);
		if (!theme.currentSettings) return null;

		return theme;
	} catch (error) {
		logger.error("themeManager", `Failed to fetch theme ${themeId} from API`, error);
		return null;
	}
}

export async function saveTheme(name: string, data: Theme, id?: string, activate = true): Promise<boolean> {
	try {
		const themes = (await getRootValue("themes")) || [];
		const themeArray = Array.isArray(themes) ? themes : [];
		const themeId = id || name;
		const index = themeArray.findIndex((t: Theme) => t.themeId === themeId);

		if (index > -1) {
			if (!(await confirmAction(`Theme "${name}" already exists. Replace it?`, "Replace Theme"))) return false;
		} else if (!(await confirmAction(`Save as "${name}"?`, "Save theme", `Theme save cancelled: ${name}`))) {
			return false;
		}

		const updatedTheme = createThemeObject(themeId, name, data);
		if (index > -1) themeArray[index] = updatedTheme;
		else themeArray.push(updatedTheme);

		await saveRootValue("themes", themeArray, true);
		if (activate) await saveRootValue("activeTheme", themeId);

		logger.info("themeManager", `Theme saved: ${name}`);
		return true;
	} catch (error) {
		logger.error("themeManager", "Failed to save theme", error);
		return false;
	}
}

export async function applyTheme(id: string, name: string): Promise<boolean> {
	if (!(await confirmAction(`Apply "${name}"?`, "Apply Theme", `Theme apply cancelled: ${name}`))) {
		return false;
	}

	try {
		const themes = (await getRootValue("themes")) || [];
		const themeData = Array.isArray(themes) ? themes.find((t: Theme) => t.themeId === id) : null;

		if (!themeData) {
			logger.warn("themeManager", `Theme not found: ${id}`);
			return false;
		}

		await importPresetToSettings(themeData, true, name);
		logger.info("themeManager", `Theme applied: ${name}`);
		return true;
	} catch (error) {
		logger.error("themeManager", "Failed to apply theme", error);
		return false;
	}
}

export async function updateTheme(id: string, name: string, latestData: Theme): Promise<boolean> {
	if (
		!(await confirmAction(`Update "${name}" to the latest version?`, "Update Theme", `Theme update cancelled: ${name}`))
	) {
		return false;
	}

	try {
		latestData.themeId = id;
		latestData.themeName = name;

		await importPresetToSettings(latestData, true, name);

		const themes = (await getRootValue("themes")) || [];
		if (Array.isArray(themes)) {
			const index = themes.findIndex((t: Theme) => t.themeId === id);
			if (index > -1) {
				themes[index] = latestData;
				await saveRootValue("themes", themes, true);
			}
		}

		logger.info("themeManager", `Theme updated: ${name}`);
		return true;
	} catch (error) {
		logger.error("themeManager", "Failed to update theme", error);
		return false;
	}
}

export async function recordThemeDownload(themeId: string): Promise<void> {
	try {
		await fetch(`${storeApiUrl()}/themes/${themeId}/download`, { method: "POST" });
	} catch (error) {
		logger.error("themeManager", `Failed to record download for theme ${themeId}`, error);
	}
}

export async function installTheme(id: string, name: string): Promise<boolean> {
	if (!(await confirmAction(`Install "${name}"?`, "Install Theme", `Theme install cancelled: ${name}`))) {
		return false;
	}

	try {
		const themeData = await fetchThemeFromApi(id);
		if (!themeData) {
			logger.error("themeManager", `Failed to fetch theme for install: ${id}`);
			return false;
		}

		await applyThemeToStorage(id, name, themeData);
		logger.info("themeManager", `Theme installed: ${name}`);
		void recordThemeDownload(id);
		return true;
	} catch (error) {
		logger.error("themeManager", "Failed to install theme", error);
		return false;
	}
}

export async function deleteTheme(id: string, name: string): Promise<boolean> {
	if (!(await confirmAction(`Delete "${name}"?`, "Delete Theme", `Theme delete cancelled: ${name}`))) {
		return false;
	}

	try {
		await deleteThemeFromStorage(id);
		logger.info("themeManager", `Theme deleted: ${name}`);
		return true;
	} catch (error) {
		logger.error("themeManager", "Failed to delete theme", error);
		return false;
	}
}

export async function isThemeInstalled(id: string): Promise<boolean> {
	try {
		const themes = (await getRootValue("themes")) || [];
		return Array.isArray(themes) && themes.some((t: Theme) => t.themeId === id);
	} catch (error) {
		logger.warn("themeManager", `Failed to check theme installation: ${id}`, error);
		return false;
	}
}

async function getActiveThemeData() {
	const activeThemeId = await getRootValue("activeTheme");
	if (!activeThemeId || activeThemeId === "Previous Settings") return null;

	const themes = (await getRootValue("themes")) || [];
	if (!Array.isArray(themes)) return null;

	const themeData = themes.find((t: Theme) => t.themeId === activeThemeId);
	if (!themeData) return null;

	return {
		data: themeData,
		id: themeData.themeId,
		name: themeData.themeName || activeThemeId,
	};
}

export async function checkAndUpdateTheme(manual: boolean = false): Promise<void> {
	const autoUpdate = await getRootValue("AutoUpdateTheme");
	if (!manual && !autoUpdate) return;

	const theme = await getActiveThemeData();
	if (!theme) {
		if (manual) logger.info("themeManager", "No custom theme active for update check");
		return;
	}

	try {
		const latestThemeData = await fetchThemeFromApi(theme.id);
		if (!latestThemeData) {
			if (manual) logger.warn("themeManager", "Could not reach update server");
			return;
		}

		await updateTheme(theme.id, theme.name, latestThemeData);
	} catch (error) {
		logger.error("themeManager", "Failed to check for theme updates", error);
	}
}
