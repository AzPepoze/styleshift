// A small stand-in for IDBFactory: the calls the pack store makes, with requests and transactions that
// finish in a microtask. It does not model version-change blocking, aborts or key ranges.

type Row = Record<string, unknown>;
type StoreData = { keyPath: string; rows: Map<unknown, Row> };
type DatabaseData = { version: number; stores: Map<string, StoreData> };

function newRequest() {
	return { result: undefined, error: undefined, onsuccess: undefined, onerror: undefined, onupgradeneeded: undefined };
}

function objectStoreOf(store: StoreData, schedule: (request: any, run: () => unknown) => void) {
	return {
		get(key: unknown) {
			const request = newRequest();
			schedule(request, () => structuredClone(store.rows.get(key)));
			return request;
		},
		getAll() {
			const request = newRequest();
			schedule(request, () => Array.from(store.rows.values(), (row) => structuredClone(row)));
			return request;
		},
		put(value: Row) {
			const request = newRequest();
			schedule(request, () => {
				const key = value[store.keyPath];
				store.rows.set(key, structuredClone(value));
				return key;
			});
			return request;
		},
		delete(key: unknown) {
			const request = newRequest();
			schedule(request, () => {
				store.rows.delete(key);
				return undefined;
			});
			return request;
		},
	};
}

function transactionOf(store: StoreData) {
	const transaction: any = { oncomplete: undefined, onerror: undefined, onabort: undefined, error: undefined };
	transaction.objectStore = () =>
		objectStoreOf(store, (request, run) => {
			queueMicrotask(() => {
				request.result = run();
				request.onsuccess?.();
				queueMicrotask(() => transaction.oncomplete?.());
			});
		});
	return transaction;
}

function connectionTo(database: DatabaseData) {
	return {
		objectStoreNames: { contains: (name: string) => database.stores.has(name) },
		createObjectStore(name: string, options: { keyPath: string }) {
			database.stores.set(name, { keyPath: options.keyPath, rows: new Map() });
		},
		transaction: (name: string) => transactionOf(database.stores.get(name) as StoreData),
	};
}

export function createFakeIndexedDb() {
	const databases = new Map<string, DatabaseData>();
	return {
		open(name: string, version: number) {
			const request: any = newRequest();
			queueMicrotask(() => {
				const database = databases.get(name) ?? { version: 0, stores: new Map() };
				databases.set(name, database);
				request.result = connectionTo(database);
				if (database.version < version) {
					database.version = version;
					request.onupgradeneeded?.();
				}
				request.onsuccess?.();
			});
			return request;
		},
	};
}
