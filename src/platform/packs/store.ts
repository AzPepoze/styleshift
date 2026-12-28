import type { InstalledPack } from "../../manager/types";
import { extensionApi } from "./api";

// ============================
// Config
// ============================

const STORE_KEY = "packs";

// ============================
// Types
// ============================

/** Installed packs by id. The manager's IndexedDB store replaces the storage-backed one when it is merged. */
export interface PackStore {
	get(id: string): Promise<InstalledPack | undefined>;
	list(): Promise<InstalledPack[]>;
	put(pack: InstalledPack): Promise<void>;
	remove(id: string): Promise<void>;
}

type PackMap = Record<string, InstalledPack>;

// ============================
// Main logic
// ============================

/** A store kept in extension storage (readable by extension pages only, never by pages or packs). */
export function createStoragePackStore(): PackStore {
	async function readAll(): Promise<PackMap> {
		const result = await extensionApi().storage.local.get(STORE_KEY);
		return (result[STORE_KEY] as PackMap | undefined) ?? {};
	}
	async function writeAll(packs: PackMap): Promise<void> {
		await extensionApi().storage.local.set({ [STORE_KEY]: packs });
	}
	return {
		async get(id) {
			return (await readAll())[id];
		},
		async list() {
			return Object.values(await readAll());
		},
		async put(pack) {
			await writeAll({ ...(await readAll()), [pack.id]: pack });
		},
		async remove(id) {
			const packs = await readAll();
			delete packs[id];
			await writeAll(packs);
		},
	};
}
