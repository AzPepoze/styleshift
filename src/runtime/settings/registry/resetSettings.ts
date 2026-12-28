import { getProject } from "../../project";
import { saveUserSetting, persistCachedDataToStorage } from "../../storage/manager";
import { refreshExtensionState } from "../../lifecycle";
import { showUserConfirmation } from "#ui/window/windowFactory";

const RESET_TITLE = "Reset settings";
const RESET_MESSAGE = "Restore every setting to the project's defaults? Your saved themes are kept.";

/** Writes the project defaults back into the live settings after the user confirms. */
export async function resetSettingsToDefaults(): Promise<void> {
	const confirmed = await showUserConfirmation(RESET_MESSAGE, RESET_TITLE);
	if (!confirmed) return;

	for (const [settingId, value] of Object.entries(getProject().defaults || {})) {
		await saveUserSetting(settingId, value, true);
	}
	await persistCachedDataToStorage();
	await refreshExtensionState();
}
