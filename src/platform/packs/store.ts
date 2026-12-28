import type { InstalledPack } from "../../manager/types";

// ============================
// Config
// ============================

const DB_NAME = "styleshift-packs";
const DB_VERSION = 1;
const STORE_NAME = "packs";

// ============================
// Types
// ============================

/** Installed packs by id. Tokens are kept here: content scripts can read chrome.storage, never this database. */
export interface PackStore {
	get(id: string): Promise<InstalledPack | undefined>;
	list(): Promise<InstalledPack[]>;
	put(pack: InstalledPack): Promise<void>;
	remove(id: string): Promise<void>;
}

// ============================
// State
// ============================

let databasePromise: Promise<IDBDatabase> | undefined;

// ============================
// Helpers
// ============================

function openDatabase(): Promise<IDBDatabase> {
	if (!databasePromise) {
		databasePromise = new Promise((resolve, reject) => {
			const request = indexedDB.open(DB_NAME, DB_VERSION);
			request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => {
				databasePromise = undefined;
				reject(request.error);
			};
		});
	}
	return databasePromise;
}

/** Runs one request in its own transaction and resolves when the transaction has committed. */
async function runOnStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
	const db = await openDatabase();
	return new Promise((resolve, reject) => {
		const transaction = db.transaction(STORE_NAME, mode);
		const request = action(transaction.objectStore(STORE_NAME));
		transaction.oncomplete = () => resolve(request.result);
		transaction.onerror = () => reject(transaction.error);
		transaction.onabort = () => reject(transaction.error);
	});
}

// ============================
// Main logic
// ============================

/** The packs store in the extension's own IndexedDB: only extension pages, never pages, content scripts or packs can read it. */
export function createIndexedDbPackStore(): PackStore {
	return {
		get: (id) => runOnStore("readonly", (store) => store.get(id)),
		list: () => runOnStore("readonly", (store) => store.getAll()),
		put: async (pack) => {
			await runOnStore("readwrite", (store) => store.put(pack));
		},
		remove: async (id) => {
			await runOnStore("readwrite", (store) => store.delete(id));
		},
	};
}
