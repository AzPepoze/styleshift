import { createNotification } from "../helpers/notifications";
import { getPlatform } from "../../platform/platform";
import { logger } from "#shared/logger";
import { projectName } from "../names";
import type { SettingValue } from "../settings/types/styleshiftTypes";

// ============================
// Config
// ============================

const USER_CODE_UNSUPPORTED_TEXT = "Custom JavaScript needs User Scripts, which is not available here.";

// ============================
// State
// ============================

const settingsWithUnsupportedCode = new Set<string>();

// ============================
// Helpers
// ============================

function notifyUserCodeUnsupported(settingId: string): void {
	if (settingsWithUnsupportedCode.has(settingId)) return;
	settingsWithUnsupportedCode.add(settingId);
	createNotification({ icon: "code_off", title: projectName, content: USER_CODE_UNSUPPORTED_TEXT, timeout: 5000 });
}

// ============================
// Main logic
// ============================

/**
 * Runs the code of one setting; an updateFunction gets the setting's value. A function runs directly. A string is user code and goes to the platform,
 * which may refuse it (see notifyUserCodeUnsupported).
 */
export async function runSettingCode(
	code: string | Function | undefined,
	settingId: string,
	value?: SettingValue,
): Promise<void> {
	if (!code) return;

	if (typeof code === "function") {
		code(value);
		return;
	}

	const result = await getPlatform().runUserCode({ code, settingId, value });
	if (!("reason" in result)) return;
	if (result.reason === "unsupported") {
		notifyUserCodeUnsupported(settingId);
		return;
	}
	logger.error("runtime", `Custom code failed for ${settingId}:`, result.message);
}
