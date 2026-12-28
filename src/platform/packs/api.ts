// ============================
// Config
// ============================

const NOT_AVAILABLE_ERROR = "The extension API is not available here.";

// ============================
// Main logic
// ============================

/** The extension API of this context: Firefox names it browser, Chromium chrome. */
export function extensionApi(): typeof chrome {
	const browserApi = (globalThis as { browser?: typeof chrome }).browser;
	if (navigator.userAgent.includes("Firefox") && browserApi) return browserApi;
	if (typeof chrome === "undefined") throw new Error(NOT_AVAILABLE_ERROR);
	return chrome;
}

/** Runtime events that only exist in some browsers: pack messages and ports (user scripts). */
export type UserScriptRuntime = {
	onUserScriptMessage?: {
		addListener(
			listener: (
				message: unknown,
				sender: chrome.runtime.MessageSender,
				reply: (value: unknown) => void,
			) => boolean | void,
		): void;
	};
	onUserScriptConnect?: { addListener(listener: (port: chrome.runtime.Port) => void): void };
};

export function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export function userScriptRuntime(): UserScriptRuntime {
	return extensionApi().runtime as unknown as UserScriptRuntime;
}
