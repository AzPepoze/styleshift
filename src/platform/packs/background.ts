import { logger } from "#shared/logger";
import type { BackgroundHandler, PackParts } from "../background";
import { errorText, extensionApi, userScriptRuntime } from "./api";
import { createPackBroker, type PackBroker } from "./broker";
import { isExtensionPageSender, isManagerCommand, runManagerCommand, type ManagerCommand } from "./managerCommands";
import { registerAllPacks } from "./registry";
import { createIndexedDbStore, type PackStore } from "../../manager/store";

// ============================
// Config
// ============================

const NOT_ALLOWED_ERROR = "Only the extension's own pages can manage packs.";
const USER_SCRIPTS_PERMISSION = "userScripts";

// ============================
// Types
// ============================

type PackMessage = { Command?: unknown; data?: unknown };

// ============================
// Helpers
// ============================

/** Manager commands answer { ok, result } or { ok: false, error }. Only extension pages may send them. */
function answerManagerCommand(
	broker: PackBroker,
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
	runManagerCommand(broker, command, data)
		.then((result) => sendResponse({ ok: true, result }))
		.catch((error) => sendResponse({ ok: false, error: errorText(error) }));
}

function grantsUserScripts(added: chrome.permissions.Permissions): boolean {
	return added.permissions?.includes(USER_SCRIPTS_PERMISSION) ?? false;
}

// ============================
// Main logic
// ============================

/** Builds the pack parts of a project with packs. `source` is the store of installed packs. */
export function createPackParts(source: PackStore = createIndexedDbStore()): PackParts {
	const broker = createPackBroker(source);
	let packListenersAttached = false;

	function registerAll(): void {
		registerAllPacks(broker.store).catch((error) =>
			logger.error("packs", "Registering packs failed:", errorText(error)),
		);
	}

	/** Attaches the pack listeners once. Firefox has the user scripts events only after the permission is granted. */
	function attachPackListeners(background: BackgroundHandler): void {
		const runtime = userScriptRuntime();
		if (packListenersAttached || !runtime.onUserScriptMessage) return;
		packListenersAttached = true;
		runtime.onUserScriptMessage.addListener((message, _sender, reply) => {
			void broker.handleRequest(message, background).then(reply);
			return true;
		});
		const acceptPort = (port: chrome.runtime.Port) => broker.acceptPort(port);
		chrome.runtime.onConnect.addListener(acceptPort);
		runtime.onUserScriptConnect?.addListener(acceptPort);
		chrome.storage.onChanged.addListener((changes, area) => {
			if (area === "local") broker.pushStorageChanges(changes);
		});
	}

	function listenForPermissions(background: BackgroundHandler): void {
		extensionApi().permissions.onAdded.addListener((added) => {
			if (!grantsUserScripts(added)) return;
			attachPackListeners(background);
			registerAll();
		});
	}

	return {
		answerManagerMessage(message, sender, sendResponse) {
			const packMessage = (message ?? {}) as PackMessage;
			if (!isManagerCommand(packMessage.Command)) return false;
			answerManagerCommand(broker, packMessage.Command, packMessage.data, sender, sendResponse);
			return true;
		},

		listen(background) {
			attachPackListeners(background);
			listenForPermissions(background);
			chrome.runtime.onInstalled.addListener(registerAll);
			chrome.runtime.onStartup.addListener(registerAll);
		},
	};
}
