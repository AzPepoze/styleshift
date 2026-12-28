import { parsePack } from "../../api/pack";
import type { InstalledPack } from "../../manager/types";
import { extensionApi } from "./api";
import { registerPack, unregisterPack } from "./registry";
import type { PackStore } from "./store";

// ============================
// Config
// ============================

const LOCAL_REPO = "local";
const MANAGER_COMMANDS = ["installPack", "removePack", "listPacks"] as const;

// ============================
// Types
// ============================

export type ManagerCommand = (typeof MANAGER_COMMANDS)[number];

// ============================
// Helpers
// ============================

async function sha256Hex(text: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function buildInstalledPack(data: { pack?: unknown }): Promise<InstalledPack> {
	const pack = parsePack(data.pack);
	const now = Date.now();
	return {
		id: pack.id,
		repo: LOCAL_REPO,
		ownerId: 0,
		repoId: 0,
		sha256: await sha256Hex(JSON.stringify(pack)),
		pack,
		enabled: true,
		token: crypto.randomUUID(),
		installedAt: now,
		checkedAt: now,
	};
}

/** Only extension pages (install and settings pages) may manage packs: a page or a content script has a site address. */
export function isExtensionPageSender(sender: chrome.runtime.MessageSender): boolean {
	const api = extensionApi();
	return sender.id === api.runtime.id && sender.url !== undefined && sender.url.startsWith(api.runtime.getURL(""));
}

export function isManagerCommand(value: unknown): value is ManagerCommand {
	return MANAGER_COMMANDS.includes(value as ManagerCommand);
}

// ============================
// Main logic
// ============================

async function installPack(store: PackStore, data: { pack?: unknown }) {
	const installed = await buildInstalledPack(data);
	await store.put(installed);
	await registerPack(installed);
	return { id: installed.id, version: installed.pack.version };
}

async function removePack(store: PackStore, data: { id?: unknown }) {
	if (typeof data.id !== "string") throw new Error("id must be a string");
	await store.remove(data.id);
	await unregisterPack(data.id);
	return true;
}

/** Lists the packs without their tokens. */
async function listPacks(store: PackStore) {
	return (await store.list()).map((pack) => ({ ...pack, token: undefined }));
}

/** Runs one manager command. The caller checks the sender first. */
export async function runManagerCommand(store: PackStore, command: ManagerCommand, data: unknown): Promise<unknown> {
	const input = (data ?? {}) as Record<string, unknown>;
	switch (command) {
		case "installPack":
			return installPack(store, input);
		case "removePack":
			return removePack(store, input);
		case "listPacks":
			return listPacks(store);
	}
}
