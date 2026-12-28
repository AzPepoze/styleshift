import { parsePack } from "../../api/pack";
import { isAppCommand, type AppCommand } from "../commands";
import type { InstalledPack } from "../../manager/types";
import { names } from "../../runtime/names";
import { extensionApi } from "./api";
import { packStorageKey } from "./constants";
import { registerPack, unregisterPack } from "./registry";
import type { PackBroker } from "./broker";
import type { PackStore } from "../../manager/store";

// ============================
// Config
// ============================

const LOCAL_REPO = "local";
const NO_ID = 0;
export const MANAGER_COMMANDS = ["installPack", "removePack", "listPacks", "sendPackCommand"] as const;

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

type Origin = { repo: string; ownerId: number; repoId: number };

function isInteger(value: unknown): value is number {
	return typeof value === "number" && Number.isInteger(value);
}

/** Where a pack comes from. Local installs have no repo; the defaults say so. */
function readOrigin(data: Record<string, unknown>): Origin {
	const repo = data.repo ?? LOCAL_REPO;
	const ownerId = data.ownerId ?? NO_ID;
	const repoId = data.repoId ?? NO_ID;
	if (typeof repo !== "string") throw new Error("repo must be a string");
	if (!isInteger(ownerId)) throw new Error("ownerId must be an integer");
	if (!isInteger(repoId)) throw new Error("repoId must be an integer");
	return { repo, ownerId, repoId };
}

async function buildInstalledPack(data: { pack?: unknown }, origin: Origin): Promise<InstalledPack> {
	const pack = parsePack(data.pack);
	const now = Date.now();
	return {
		id: pack.id,
		...origin,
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

async function installPack(store: PackStore, data: Record<string, unknown>) {
	const installed = await buildInstalledPack(data as { pack?: unknown }, readOrigin(data));
	await checkCanInstall(store, installed);
	await store.put(installed);
	await registerPack(installed);
	return { id: installed.id, version: installed.pack.version };
}

/** Removes the pack, its data and its open ports, so a pack installed later under this id starts with nothing. */
async function removePack(broker: PackBroker, data: { id?: unknown }) {
	if (typeof data.id !== "string") throw new Error("id must be a string");
	await broker.store.remove(data.id);
	broker.disconnectPack(data.id);
	await extensionApi().storage.local.remove(packStorageKey(data.id));
	await unregisterPack(data.id);
	return true;
}

/** Same repo: the same repoId when the repoId is set, else the same repo text. */
function isSameRepo(installed: InstalledPack, candidate: Origin): boolean {
	if (candidate.repoId !== NO_ID) return installed.repoId === candidate.repoId;
	return installed.repo === candidate.repo;
}

/** A pack may not take over another pack's id, nor the id of the project that hosts the packs. */
async function checkCanInstall(store: PackStore, candidate: InstalledPack): Promise<void> {
	if (candidate.id === names.storageKey) throw new Error(`The id "${candidate.id}" belongs to StyleShift itself.`);
	const existing = await store.get(candidate.id);
	if (existing && !isSameRepo(existing, candidate)) {
		throw new Error(`Another pack already uses the id "${candidate.id}".`);
	}
}

/** Lists the packs without their tokens. */
async function listPacks(store: PackStore) {
	return (await store.list()).map((pack) => ({ ...pack, token: undefined }));
}

/** Sends one app command to one pack, in one tab only. Other packs and other tabs get nothing. */
function sendPackCommand(broker: PackBroker, data: Record<string, unknown>): boolean {
	if (typeof data.id !== "string") throw new Error("id must be a string");
	if (!isInteger(data.tabId)) throw new Error("tabId must be an integer");
	if (!isAppCommand(data.command)) throw new Error("command must be an app command");
	const delivered = broker.pushCommandToPack(data.id, data.tabId, data.command as AppCommand);
	if (delivered === 0) throw new Error(`The pack "${data.id}" is not running in this tab.`);
	return true;
}

/** Runs one manager command. The caller checks the sender first. */
export async function runManagerCommand(broker: PackBroker, command: ManagerCommand, data: unknown): Promise<unknown> {
	const input = (data ?? {}) as Record<string, unknown>;
	switch (command) {
		case "installPack":
			return installPack(broker.store, input);
		case "removePack":
			return removePack(broker, input);
		case "listPacks":
			return listPacks(broker.store);
		case "sendPackCommand":
			return sendPackCommand(broker, input);
	}
}
