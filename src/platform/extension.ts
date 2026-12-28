import { isAppCommand, type AppCommand, type BackgroundCommand } from "./commands";
import { sendWithRetry } from "./sendWithRetry";
import type { Platform, RunUserCodeRequest, RunUserCodeResult, StorageArea } from "./platform";
import { setPlatform } from "./platform";

// ============================
// Config
// ============================

const USER_SCRIPTS_MESSAGE = "Custom JavaScript needs User Scripts, which is not available here.";

// ============================
// Helpers
// ============================

function createStorageArea(): StorageArea {
	return {
		async get(key) {
			const result = await chrome.storage.local.get(key);
			return result[key];
		},
		async set(key, value) {
			await chrome.storage.local.set({ [key]: value });
		},
		async remove(key) {
			await chrome.storage.local.remove(key);
		},
		async clear() {
			await chrome.storage.local.clear();
		},
		onChanged(callback) {
			const listener = (changes: Record<string, chrome.storage.StorageChange>) => {
				callback(Object.fromEntries(Object.entries(changes).map(([key, change]) => [key, change.newValue])));
			};
			chrome.storage.onChanged.addListener(listener);
			return () => chrome.storage.onChanged.removeListener(listener);
		},
	};
}

function currentOrigin(): string {
	return chrome.runtime.getURL("").slice(0, -1);
}

async function importBundledModule(fileName: string): Promise<any> {
	const module = await import(chrome.runtime.getURL(`modules/${fileName}`));
	return module.default?.default || module.default;
}

function sendBackgroundCommand<T>(command: BackgroundCommand, data?: unknown): Promise<T> {
	return sendWithRetry(() => chrome.runtime.sendMessage({ Command: command, data }));
}

function userCodeUnsupported(): RunUserCodeResult {
	return { ok: false, reason: "unsupported", message: USER_SCRIPTS_MESSAGE };
}

// ============================
// Main logic
// ============================

/** Builds the Platform for a browser extension content script. Reads browser APIs only when called. */
export function createExtensionPlatform(): Platform {
	return {
		kind: "extension",
		get isSettingsPage() {
			return window.location.origin === currentOrigin();
		},
		get version() {
			return chrome.runtime.getManifest().version;
		},
		assetUrl: (path) => chrome.runtime.getURL(path),
		storage: createStorageArea(),
		// The browser clears the runtime id when the extension is updated or removed.
		isActive: () => chrome.runtime?.id !== undefined,
		send: (command, data) => sendBackgroundCommand(command, data),
		onCommand(callback) {
			const listener = (message: unknown) => {
				if (isAppCommand(message)) callback(message as AppCommand);
			};
			chrome.runtime.onMessage.addListener(listener);
			return () => chrome.runtime.onMessage.removeListener(listener);
		},
		importModule: (name) => importBundledModule(`${name}.js`),
		createWorker: async (name) => new Worker(chrome.runtime.getURL(`workers/${name}.js`)),
		// Page scripts run only through User Scripts, which this platform does not have yet.
		runUserCode: async (_request: RunUserCodeRequest) => userCodeUnsupported(),
	};
}

/** Installs the extension platform. Call once, before the project's definition runs. */
export function installExtensionPlatform(): void {
	setPlatform(createExtensionPlatform());
}
