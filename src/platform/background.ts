import { logger } from "#shared/logger";
import { APP_COMMANDS, type AppCommand, type BackgroundCommand } from "./commands";
import { userScriptRuntime } from "./packs/api";
import { createPackBroker } from "./packs/broker";
import {
	isExtensionPageSender,
	isManagerCommand,
	runManagerCommand,
	type ManagerCommand,
} from "./packs/managerCommands";
import { registerAllPacks } from "./packs/registry";
import { createIndexedDbPackStore } from "./packs/store";

// ============================
// Config
// ============================

const SETTINGS_PAGE_PATH = "setting/styleshift.html";
const NOT_ALLOWED_ERROR = "Only the extension's own pages can manage packs.";

// ============================
// State
// ============================

const packBroker = createPackBroker(createIndexedDbPackStore());
const packStore = packBroker.store;

// ============================
// Helpers
// ============================

async function forwardShortcutToActiveTab(command: AppCommand): Promise<void> {
	const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
	if (tab?.id) {
		chrome.tabs.sendMessage(tab.id, command);
		packBroker.pushCommand(command, tab.id);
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

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function isBackgroundCommand(value: unknown): value is BackgroundCommand {
	return value === "openSettingPage" || value === "getCommands" || value === "editCommands";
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

/** Manager commands answer { ok, result } or { ok: false, error }. Only extension pages may send them. */
function answerManagerCommand(
	command: ManagerCommand,
	data: unknown,
	sender: chrome.runtime.MessageSender,
	sendResponse: (response: unknown) => void,
): void {
	if (!isExtensionPageSender(sender)) {
		logger.error("packs", "Refused a manager command from a page");
		sendResponse({ ok: false, error: NOT_ALLOWED_ERROR });
		return;
	}
	runManagerCommand(packStore, command, data)
		.then((result) => sendResponse({ ok: true, result }))
		.catch((error) => sendResponse({ ok: false, error: errorText(error) }));
}

function listenForCommands(): void {
	chrome.commands.onCommand.addListener((command: string) => {
		logger.info("command", `Command "${command}" triggered`);
		if (APP_COMMANDS.includes(command as AppCommand)) {
			forwardShortcutToActiveTab(command as AppCommand);
		}
	});
}

function listenForPageMessages(): void {
	chrome.runtime.onMessage.addListener((message: { Command?: unknown; error?: string }, sender, sendResponse) => {
		const isError = message?.Command === "workerError" || Boolean(message?.error);
		logger[isError ? "error" : "info"]("message", "Incoming message:", message);

		if (isManagerCommand(message?.Command)) {
			answerManagerCommand(message.Command, (message as { data?: unknown }).data, sender, sendResponse);
			return true;
		}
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

function listenForPacks(): void {
	const runtime = userScriptRuntime();
	runtime.onUserScriptMessage?.addListener((message, _sender, reply) => {
		void packBroker.handleRequest(message, handleBackgroundCommand).then(reply);
		return true;
	});
	const acceptPort = (port: chrome.runtime.Port) => packBroker.acceptPort(port);
	chrome.runtime.onConnect.addListener(acceptPort);
	runtime.onUserScriptConnect?.addListener(acceptPort);
	chrome.storage.onChanged.addListener((changes, area) => {
		if (area === "local") packBroker.pushStorageChanges(changes);
	});
	const startPacks = () => {
		registerAllPacks(packStore).catch((error) => logger.error("packs", "Registering packs failed:", errorText(error)));
	};
	chrome.runtime.onInstalled.addListener(startPacks);
	chrome.runtime.onStartup.addListener(startPacks);
}

/** Starts the background service worker listeners. */
export function startBackground(): void {
	listenForCommands();
	listenForPageMessages();
	listenForPacks();
}
