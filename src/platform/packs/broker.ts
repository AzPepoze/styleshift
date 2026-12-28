import { logger } from "#shared/logger";
import type { AppCommand, BackgroundCommand } from "../commands";
import { errorText, extensionApi } from "./api";
import { PACK_PORT_NAME, packStorageKey } from "./constants";
import type { PackStore } from "../../manager/store";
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

type PortPush = { command: AppCommand } | { changes: Record<string, unknown> } | { removed: true };

/** What a token stands for. */
type PackIdentity = { id: string; version: string };

export type PackBroker = {
	/** The store the manager writes through: a put or a remove drops the token index. */
	store: PackStore;
	handleRequest(raw: unknown, background: BackgroundHandler): Promise<PackReply>;
	acceptPort(port: chrome.runtime.Port): void;
	/** Sends the command to every open port of the pack in the tab. Returns how many ports got it. */
	pushCommandToPack(packId: string, tabId: number, command: AppCommand): number;
	pushStorageChanges(changes: Record<string, chrome.storage.StorageChange>): void;
	/** Disconnects every open port of one pack and forgets them. */
	disconnectPack(packId: string): void;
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

/** Token -> pack for every enabled pack. Built from the store, so a lookup does not read every pack each time. */
async function buildTokenIndex(store: PackStore): Promise<Map<string, PackIdentity>> {
	const index = new Map<string, PackIdentity>();
	for (const pack of await store.list()) {
		if (pack.enabled) index.set(pack.token, { id: pack.id, version: pack.pack.version });
	}
	return index;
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
export function createPackBroker(source: PackStore): PackBroker {
	const ports = new Map<string, Set<chrome.runtime.Port>>();
	let tokenIndex: Map<string, PackIdentity> | undefined;
	let indexGeneration = 0;

	function dropTokenIndex(): void {
		indexGeneration += 1;
		tokenIndex = undefined;
	}

	/** Builds the index once; a change made while it was building leaves it unset, so the next lookup rebuilds it. */
	async function currentTokenIndex(): Promise<Map<string, PackIdentity>> {
		if (tokenIndex) return tokenIndex;
		const generation = indexGeneration;
		const index = await buildTokenIndex(source);
		if (generation === indexGeneration) tokenIndex = index;
		return index;
	}

	async function findPackByToken(token: unknown): Promise<PackIdentity | undefined> {
		if (typeof token !== "string") return undefined;
		return (await currentTokenIndex()).get(token);
	}

	const store: PackStore = {
		get: (id) => source.get(id),
		list: () => source.list(),
		async put(pack) {
			await source.put(pack);
			dropTokenIndex();
		},
		async remove(id) {
			await source.remove(id);
			dropTokenIndex();
		},
	};

	async function runCommand(pack: PackIdentity, command: PackCommand, data: unknown, background: BackgroundHandler) {
		if (command === "boot") return { id: pack.id, version: pack.version };
		if (command === "openSettingPage" || command === "getCommands" || command === "editCommands") {
			return background(command);
		}
		const storage = (data ?? {}) as { key?: unknown; field?: unknown; value?: unknown };
		if (storage.key !== packStorageKey(pack.id)) throw new Error(OTHER_KEY);
		return runStorageCommand(command, { ...storage, key: packStorageKey(pack.id) });
	}

	function send(port: chrome.runtime.Port, message: PortPush): boolean {
		try {
			port.postMessage(message);
			return true;
		} catch {
			ports.forEach((set) => set.delete(port));
			return false;
		}
	}

	/** Tells the pack it is no longer installed, so its copy in an open tab stops asking to reconnect. */
	function closeAsRemoved(port: chrome.runtime.Port): void {
		send(port, { removed: true });
		port.disconnect();
	}

	function attachPort(packId: string, port: chrome.runtime.Port): void {
		const set = ports.get(packId) ?? new Set<chrome.runtime.Port>();
		set.add(port);
		ports.set(packId, set);
		port.onDisconnect.addListener(() => set.delete(port));
	}

	return {
		store,
		async handleRequest(raw, background) {
			const request = (raw ?? {}) as Partial<PackRequest>;
			const pack = await findPackByToken(request.token);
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
				const pack = await findPackByToken(message?.token);
				if (!pack) {
					logger.error("packs", "Refused a pack port: unknown token");
					closeAsRemoved(port);
					return;
				}
				attached = true;
				attachPort(pack.id, port);
			});
		},

		pushCommandToPack(packId, tabId, command) {
			let delivered = 0;
			for (const port of ports.get(packId) ?? []) {
				if (port.sender?.tab?.id === tabId && send(port, { command })) delivered += 1;
			}
			return delivered;
		},

		disconnectPack(packId) {
			for (const port of ports.get(packId) ?? []) closeAsRemoved(port);
			ports.delete(packId);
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
