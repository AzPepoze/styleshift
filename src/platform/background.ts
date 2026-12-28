import { logger } from "#shared/logger";
import { APP_COMMANDS, type AppCommand, type BackgroundCommand } from "./commands";

// ============================
// Config
// ============================

const SETTINGS_PAGE_PATH = "setting/styleshift.html";

// ============================
// Helpers
// ============================

async function forwardShortcutToActiveTab(command: AppCommand): Promise<void> {
	const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
	if (tab?.id) {
		chrome.tabs.sendMessage(tab.id, command);
	}
}

function openSettingsPage(): boolean {
	chrome.tabs.create({ url: chrome.runtime.getURL(SETTINGS_PAGE_PATH) });
	return true;
}

function readCommands(): Promise<chrome.commands.Command[]> {
	return new Promise((resolve) => {
		chrome.commands.getAll((commands) => resolve(commands || []));
	});
}

/** Chrome has a shortcuts page; Firefox has no such page and opens its own shortcut settings instead. */
function openShortcutsPage(): boolean {
	const commands = chrome.commands as typeof chrome.commands & { openShortcutSettings?: () => Promise<void> };
	if (commands.openShortcutSettings) {
		void commands.openShortcutSettings();
	} else {
		chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
	}
	return true;
}

// ============================
// Main logic
// ============================

async function handleBackgroundCommand(command: BackgroundCommand): Promise<unknown> {
	switch (command) {
		case "openSettingPage":
			return openSettingsPage();
		case "getCommands":
			return await readCommands();
		case "editCommands":
			return openShortcutsPage();
	}
}

function isBackgroundCommand(value: unknown): value is BackgroundCommand {
	return value === "openSettingPage" || value === "getCommands" || value === "editCommands";
}

/** Starts the background service worker listeners. */
export function startBackground(): void {
	chrome.commands.onCommand.addListener((command: string) => {
		logger.info("command", `Command "${command}" triggered`);
		if (APP_COMMANDS.includes(command as AppCommand)) {
			forwardShortcutToActiveTab(command as AppCommand);
		}
	});

	chrome.runtime.onMessage.addListener((message: { Command?: unknown; error?: string }, _sender, sendResponse) => {
		const isError = message?.Command === "workerError" || Boolean(message?.error);
		logger[isError ? "error" : "info"]("message", "Incoming message:", message);

		if (!isBackgroundCommand(message?.Command)) return false;

		handleBackgroundCommand(message.Command)
			.then((result) => sendResponse(result))
			.catch((error) => {
				logger.error("message", "Error handling message:", error);
				sendResponse(false);
			});
		return true;
	});
}
