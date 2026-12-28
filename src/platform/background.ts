import { logger } from "#shared/logger";
import { APP_COMMANDS, type AppCommand, type BackgroundCommand } from "./commands";

// ============================
// Config
// ============================

const SETTINGS_PAGE_PATH = "setting/styleshift.html";

// ============================
// Types
// ============================

export type BackgroundHandler = (command: BackgroundCommand) => Promise<unknown>;

/** What a packs project's background adds. A project without packs passes none, so its background has no pack code. */
export type PackParts = {
	/** Answers a manager command from an extension page. Returns true when the message was one. */
	answerManagerMessage(
		message: unknown,
		sender: chrome.runtime.MessageSender,
		sendResponse: (response: unknown) => void,
	): boolean;
	/** Starts the pack listeners. The background hands in its own command handler for the packs' requests. */
	listen(background: BackgroundHandler): void;
};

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

function isBackgroundCommand(value: unknown): value is BackgroundCommand {
	return value === "openSettingPage" || value === "getCommands" || value === "editCommands";
}

/** Logs the command name only: a message can carry a whole pack or a token. */
function commandName(message: { Command?: unknown } | undefined): string {
	return typeof message?.Command === "string" ? message.Command : "unknown";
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

function listenForCommands(): void {
	chrome.commands.onCommand.addListener((command: string) => {
		logger.info("command", `Command "${command}" triggered`);
		if (APP_COMMANDS.includes(command as AppCommand)) {
			forwardShortcutToActiveTab(command as AppCommand);
		}
	});
}

function listenForPageMessages(packs: PackParts | null): void {
	chrome.runtime.onMessage.addListener((message: { Command?: unknown; error?: string }, sender, sendResponse) => {
		const isError = message?.Command === "workerError" || Boolean(message?.error);
		logger[isError ? "error" : "info"]("message", "Incoming message:", commandName(message));

		if (packs?.answerManagerMessage(message, sender, sendResponse)) return true;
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

/** Starts the background service worker listeners. Pass the pack parts only in a project with packs. */
export function startBackground(packs: PackParts | null = null): void {
	listenForCommands();
	listenForPageMessages(packs);
	packs?.listen(handleBackgroundCommand);
}
