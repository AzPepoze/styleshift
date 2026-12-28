import type { InstalledPack } from "./types";

// ============================
// Config
// ============================

const DB_NAME = "styleshift-packs";
const DB_VERSION = 1;
const STORE_NAME = "packs";
const KEY_PATH = "id";
const READ_ONLY = "readonly";
const READ_WRITE = "readwrite";

// ============================
// Types
// ============================

/** Installed packs by id. Tokens are kept here: content scripts can read chrome.storage, never this database. */
export type PackStore = {
	get(id: string): Promise<InstalledPack | undefined>;
	list(): Promise<InstalledPack[]>;
	put(pack: InstalledPack): Promise<void>;
	remove(id: string): Promise<void>;
};

type Mode = typeof READ_ONLY | typeof READ_WRITE;

// ============================
// Helpers
// ============================

function createStore(db: IDBDatabase) {
	if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: KEY_PATH });
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = factory.open(DB_NAME, DB_VERSION);
		request.onupgradeneeded = () => createStore(request.result);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

/** Opens the database on the first request and keeps it. A failed open is tried again on the next request. */
function openOnFirstUse(factory: IDBFactory | undefined): () => Promise<IDBDatabase> {
	let database: Promise<IDBDatabase> | undefined;
	return () => {
		database ??= openDatabase(factory ?? indexedDB).catch((error) => {
			database = undefined;
			throw error;
		});
		return database;
	};
}

/** Runs one request in its own transaction. Resolves when the transaction commits, so a write is on disk before it resolves. */
function runInTransaction<T>(
	openOnce: () => Promise<IDBDatabase>,
	mode: Mode,
	operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
	return openOnce().then(
		(db) =>
			new Promise<T>((resolve, reject) => {
				const transaction = db.transaction(STORE_NAME, mode);
				const request = operation(transaction.objectStore(STORE_NAME));
				transaction.oncomplete = () => resolve(request.result);
				transaction.onerror = () => reject(transaction.error);
				transaction.onabort = () => reject(transaction.error);
			}),
	);
}

// ============================
// Main logic
// ============================

/** A store kept in memory. Values are copied in and out, as IndexedDB copies them. */
export function createMemoryStore(): PackStore {
	const packs = new Map<string, InstalledPack>();
	return {
		async get(id) {
			const pack = packs.get(id);
			return pack === undefined ? undefined : structuredClone(pack);
		},
		async list() {
			return Array.from(packs.values(), (pack) => structuredClone(pack));
		},
		async put(pack) {
			packs.set(pack.id, structuredClone(pack));
		},
		async remove(id) {
			packs.delete(id);
		},
	};
}

/** The installed packs in the extension's IndexedDB. Pass another IDBFactory to test it without a browser. */
export function createIndexedDbStore(factory?: IDBFactory): PackStore {
	const openOnce = openOnFirstUse(factory);
	return {
		get: (id) => runInTransaction(openOnce, READ_ONLY, (store) => store.get(id)),
		list: () => runInTransaction(openOnce, READ_ONLY, (store) => store.getAll()),
		put: (pack) => runInTransaction(openOnce, READ_WRITE, (store) => store.put(pack)).then(() => undefined),
		remove: (id) => runInTransaction(openOnce, READ_WRITE, (store) => store.delete(id)).then(() => undefined),
	};
}
