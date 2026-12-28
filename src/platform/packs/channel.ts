import { isAppCommand, type AppCommand } from "../commands";
import { sendWithRetry } from "../sendWithRetry";
import { extensionApi } from "./api";
import { PACK_PORT_NAME } from "./constants";
import type { PackCommand, PackReply } from "./types";

// ============================
// Config
// ============================

const RECONNECT_MS = 1000;
const NO_REPLY_ERROR = "The background sent no reply.";

// ============================
// Types
// ============================

export type PackChannel = {
	request<T>(command: PackCommand, data?: unknown): Promise<T>;
	onCommand(callback: (command: AppCommand) => void): () => void;
	onChanges(callback: (changes: Record<string, unknown>) => void): () => void;
	/** False once the background said this pack is no longer installed. */
	isInstalled(): boolean;
};

type PortMessage = { command?: unknown; changes?: Record<string, unknown>; removed?: true };

// ============================
// Helpers
// ============================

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
	let installed = true;

	function dispatch(message: PortMessage): void {
		if (message.removed) installed = false;
		if (isAppCommand(message.command)) {
			for (const listener of commandListeners) listener(message.command);
		}
		if (message.changes) {
			for (const listener of changeListeners) listener(message.changes);
		}
	}

	function reconnectLater(): void {
		if (installed) setTimeout(openPort, RECONNECT_MS);
	}

	function openPort(): void {
		try {
			const port = extensionApi().runtime.connect({ name: PACK_PORT_NAME });
			port.onMessage.addListener(dispatch);
			port.onDisconnect.addListener(reconnectLater);
			port.postMessage({ token });
		} catch {
			reconnectLater();
		}
	}

	function startPort(): void {
		if (portStarted) return;
		portStarted = true;
		openPort();
	}

	return {
		async request<T>(command: PackCommand, data?: unknown): Promise<T> {
			const reply = await sendWithRetry(() => extensionApi().runtime.sendMessage({ token, command, data }));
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
		isInstalled: () => installed,
	};
}
