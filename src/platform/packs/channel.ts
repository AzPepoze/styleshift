import { isAppCommand, type AppCommand } from "../commands";
import { sendWithRetry } from "../sendWithRetry";
import { PACK_PORT_NAME } from "./constants";
import type { PackCommand, PackReply } from "./types";

// ============================
// Config
// ============================

const RECONNECT_MS = 1000;
const NO_REPLY_ERROR = "The background sent no reply.";
const NOT_AVAILABLE_ERROR = "Pack messaging is not available in this browser.";

// ============================
// Types
// ============================

export type PackChannel = {
	request<T>(command: PackCommand, data?: unknown): Promise<T>;
	onCommand(callback: (command: AppCommand) => void): () => void;
	onChanges(callback: (changes: Record<string, unknown>) => void): () => void;
};

type PortMessage = { command?: unknown; changes?: Record<string, unknown> };

// ============================
// Helpers
// ============================

/** The extension API of the pack's world: Firefox names it browser, Chromium chrome. */
function packApi(): typeof chrome {
	const api = navigator.userAgent.includes("Firefox") ? (globalThis as { browser?: typeof chrome }).browser : undefined;
	if (api) return api;
	if (typeof chrome === "undefined") throw new Error(NOT_AVAILABLE_ERROR);
	return chrome;
}

function unwrapReply<T>(reply: PackReply | undefined): T {
	if (!reply) throw new Error(NO_REPLY_ERROR);
	if (reply.ok === false) throw new Error(reply.error);
	return reply.result as T;
}

function removeFrom<T>(set: Set<T>, item: T): () => void {
	return () => set.delete(item);
}

// ============================
// Main logic
// ============================

/** Talks to the background for one pack. Requests carry the token; the port carries pushes back. */
export function createPackChannel(token: string): PackChannel {
	const commandListeners = new Set<(command: AppCommand) => void>();
	const changeListeners = new Set<(changes: Record<string, unknown>) => void>();
	let portStarted = false;

	function dispatch(message: PortMessage): void {
		if (isAppCommand(message.command)) {
			for (const listener of commandListeners) listener(message.command);
		}
		if (message.changes) {
			for (const listener of changeListeners) listener(message.changes);
		}
	}

	function openPort(): void {
		try {
			const port = packApi().runtime.connect({ name: PACK_PORT_NAME });
			port.onMessage.addListener(dispatch);
			port.onDisconnect.addListener(() => setTimeout(openPort, RECONNECT_MS));
			port.postMessage({ token });
		} catch {
			setTimeout(openPort, RECONNECT_MS);
		}
	}

	function startPort(): void {
		if (portStarted) return;
		portStarted = true;
		openPort();
	}

	return {
		async request<T>(command: PackCommand, data?: unknown): Promise<T> {
			const reply = await sendWithRetry(() => packApi().runtime.sendMessage({ token, command, data }));
			return unwrapReply<T>(reply as PackReply | undefined);
		},
		onCommand(callback) {
			startPort();
			commandListeners.add(callback);
			return removeFrom(commandListeners, callback);
		},
		onChanges(callback) {
			startPort();
			changeListeners.add(callback);
			return removeFrom(changeListeners, callback);
		},
	};
}
