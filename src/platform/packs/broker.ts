import { logger } from "#shared/logger";
import type { InstalledPack } from "../../manager/types";
import type { AppCommand, BackgroundCommand } from "../commands";
import { extensionApi } from "./api";
import { PACK_PORT_NAME, packStorageKey } from "./constants";
import type { PackStore } from "./store";
import type { PackCommand, PackReply, PackRequest } from "./types";

// ============================
// Config
// ============================

const PACK_COMMANDS: readonly PackCommand[] = [
	"boot",
	"storageGet",
	"storageSet",
	"storageRemove",
	"storageClear",
	"openSettingPage",
	"getCommands",
	"editCommands",
];
const PACK_STORAGE_PREFIX = "pack:";
const UNKNOWN_TOKEN = "unknown token";
const UNKNOWN_COMMAND = "unknown command";
const OTHER_KEY = "key is not the pack's own";
const BAD_FIELD = "storage field must be a string";

// ============================
// Types
// ============================

export type BackgroundHandler = (command: BackgroundCommand) => Promise<unknown>;

type PortPush = { command: AppCommand } | { changes: Record<string, unknown> };

export type PackBroker = {
	handleRequest(raw: unknown, background: BackgroundHandler): Promise<PackReply>;
	acceptPort(port: chrome.runtime.Port): void;
	pushCommand(command: AppCommand, tabId: number): void;
	pushStorageChanges(changes: Record<string, chrome.storage.StorageChange>): void;
};

// ============================
// Helpers
// ============================

function refuse(reason: string): PackReply {
	logger.error("packs", `Refused a pack request: ${reason}`);
	return { ok: false, error: reason };
}

function isPackCommand(value: unknown): value is PackCommand {
	return PACK_COMMANDS.includes(value as PackCommand);
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

async function findPackByToken(store: PackStore, token: unknown): Promise<InstalledPack | undefined> {
	if (typeof token !== "string") return undefined;
	return (await store.list()).find((pack) => pack.token === token);
}

async function readStorageObject(key: string): Promise<Record<string, unknown>> {
	const result = await extensionApi().storage.local.get(key);
	return (result[key] as Record<string, unknown> | undefined) ?? {};
}

async function writeStorageObject(key: string, object: Record<string, unknown>): Promise<void> {
	await extensionApi().storage.local.set({ [key]: object });
}

/** Storage commands work on the pack's own key only: the field lives inside that key's object. */
async function runStorageCommand(command: PackCommand, data: { key: string; field?: unknown; value?: unknown }) {
	if (command === "storageClear") return extensionApi().storage.local.remove(data.key);
	if (typeof data.field !== "string") throw new Error(BAD_FIELD);
	const object = await readStorageObject(data.key);
	if (command === "storageGet") return object[data.field];
	if (command === "storageSet") {
		await writeStorageObject(data.key, { ...object, [data.field]: data.value });
		return true;
	}
	const { [data.field]: _removed, ...rest } = object;
	await writeStorageObject(data.key, rest);
	return true;
}

function changedFields(oldValue: unknown, newValue: unknown): Record<string, unknown> {
	const before = (oldValue ?? {}) as Record<string, unknown>;
	const after = (newValue ?? {}) as Record<string, unknown>;
	const fields = new Set([...Object.keys(before), ...Object.keys(after)]);
	const changes: Record<string, unknown> = {};
	for (const field of fields) {
		if (JSON.stringify(before[field]) !== JSON.stringify(after[field])) changes[field] = after[field];
	}
	return changes;
}

// ============================
// Main logic
// ============================

/** Answers pack requests and holds the ports of the packs. The pack id comes from the token only. */
export function createPackBroker(store: PackStore): PackBroker {
	const ports = new Map<string, Set<chrome.runtime.Port>>();

	async function runCommand(pack: InstalledPack, command: PackCommand, data: unknown, background: BackgroundHandler) {
		if (command === "boot") return { id: pack.id, version: pack.pack.version };
		if (command === "openSettingPage" || command === "getCommands" || command === "editCommands") {
			return background(command);
		}
		const storage = (data ?? {}) as { key?: unknown; field?: unknown; value?: unknown };
		if (storage.key !== packStorageKey(pack.id)) throw new Error(OTHER_KEY);
		return runStorageCommand(command, { ...storage, key: packStorageKey(pack.id) });
	}

	function send(port: chrome.runtime.Port, message: PortPush): void {
		try {
			port.postMessage(message);
		} catch {
			ports.forEach((set) => set.delete(port));
		}
	}

	function attachPort(packId: string, port: chrome.runtime.Port): void {
		const set = ports.get(packId) ?? new Set<chrome.runtime.Port>();
		set.add(port);
		ports.set(packId, set);
		port.onDisconnect.addListener(() => set.delete(port));
	}

	return {
		async handleRequest(raw, background) {
			const request = (raw ?? {}) as Partial<PackRequest>;
			const pack = await findPackByToken(store, request.token);
			if (!pack) return refuse(UNKNOWN_TOKEN);
			if (!isPackCommand(request.command)) return refuse(UNKNOWN_COMMAND);
			try {
				return { ok: true, result: await runCommand(pack, request.command, request.data, background) };
			} catch (error) {
				return refuse(errorText(error));
			}
		},

		acceptPort(port) {
			if (port.name !== PACK_PORT_NAME) return;
			let attached = false;
			port.onMessage.addListener(async (message: { token?: unknown }) => {
				if (attached) return;
				const pack = await findPackByToken(store, message?.token);
				if (!pack) {
					logger.error("packs", "Refused a pack port: unknown token");
					port.disconnect();
					return;
				}
				attached = true;
				attachPort(pack.id, port);
			});
		},

		pushCommand(command, tabId) {
			for (const set of ports.values()) {
				for (const port of set) {
					if (port.sender?.tab?.id === tabId) send(port, { command });
				}
			}
		},

		pushStorageChanges(changes) {
			for (const [key, change] of Object.entries(changes)) {
				if (!key.startsWith(PACK_STORAGE_PREFIX)) continue;
				const packId = key.slice(PACK_STORAGE_PREFIX.length);
				const fields = changedFields(change.oldValue, change.newValue);
				if (Object.keys(fields).length === 0) continue;
				for (const port of ports.get(packId) ?? []) send(port, { changes: fields });
			}
		},
	};
}
