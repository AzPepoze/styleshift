// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { createIndexedDbStore, createMemoryStore } from "../../src/manager/store";
import { createFakeIndexedDb } from "./fakeIndexedDb";

const PACK = {
	format: 1,
	id: "starter",
	name: "Starter",
	version: "1.0.0",
	runtime: "^1.0.0",
	matches: ["https://example.com/*"],
	runAt: "document_start",
	allFrames: false,
	code: "1;",
};

function installed(id, overrides = {}) {
	return {
		id,
		repo: "alice/starter-pack",
		ownerId: 77,
		repoId: 4242,
		sha256: "a",
		pack: { ...PACK, id },
		enabled: true,
		token: `token-${id}`,
		installedAt: 1,
		checkedAt: 1,
		...overrides,
	};
}

const STORE_KINDS = {
	memory: () => createMemoryStore(),
	indexedDb: () => createIndexedDbStore(createFakeIndexedDb()),
};

for (const [kind, makeStore] of Object.entries(STORE_KINDS)) {
	test(`${kind} store: an empty store has no packs`, async () => {
		const store = makeStore();
		expect(await store.get("starter")).toBeUndefined();
		expect(await store.list()).toEqual([]);
	});

	test(`${kind} store: put then get and list return the pack`, async () => {
		const store = makeStore();
		await store.put(installed("starter"));
		expect(await store.get("starter")).toEqual(installed("starter"));
		expect((await store.list()).map((item) => item.id)).toEqual(["starter"]);
	});

	test(`${kind} store: put on an existing id replaces the pack`, async () => {
		const store = makeStore();
		await store.put(installed("starter"));
		await store.put(installed("starter", { enabled: false }));
		expect((await store.get("starter")).enabled).toBe(false);
		expect(await store.list()).toHaveLength(1);
	});

	test(`${kind} store: lists every pack and remove deletes only the named one`, async () => {
		const store = makeStore();
		await store.put(installed("alpha"));
		await store.put(installed("beta"));
		const ids = (await store.list()).map((item) => item.id).sort();
		expect(ids).toEqual(["alpha", "beta"]);
		await store.remove("alpha");
		expect(await store.get("alpha")).toBeUndefined();
		expect((await store.list()).map((item) => item.id)).toEqual(["beta"]);
	});

	test(`${kind} store: removing a missing id does nothing`, async () => {
		const store = makeStore();
		await store.remove("missing");
		expect(await store.list()).toEqual([]);
	});

	test(`${kind} store: changing a returned or put object does not change the stored pack`, async () => {
		const store = makeStore();
		const input = installed("starter");
		await store.put(input);
		input.enabled = false;
		const read = await store.get("starter");
		read.enabled = false;
		expect((await store.get("starter")).enabled).toBe(true);
	});
}

test("indexedDb store opens the packs database at its name and version", async () => {
	const fake = createFakeIndexedDb();
	const opened = [];
	const factory = {
		open(name, version) {
			opened.push([name, version]);
			return fake.open(name, version);
		},
	};
	const store = createIndexedDbStore(factory);
	await store.put(installed("starter"));
	expect(opened).toEqual([["styleshift-packs", 1]]);
});

test("indexedDb store keeps packs for a second store on the same database", async () => {
	const fake = createFakeIndexedDb();
	await createIndexedDbStore(fake).put(installed("starter"));
	const reopened = createIndexedDbStore(fake);
	expect((await reopened.get("starter")).id).toBe("starter");
});

test("indexedDb store rejects when the database cannot open", async () => {
	const failing = {
		open() {
			const request: any = { result: undefined, error: new Error("blocked") };
			queueMicrotask(() => request.onerror?.());
			return request;
		},
	};
	const store = createIndexedDbStore(failing);
	await expect(store.get("starter")).rejects.toThrow("blocked");
});

test("a failed open is tried again on the next request", async () => {
	const working = createFakeIndexedDb();
	let opens = 0;
	const flaky = {
		open(...args) {
			opens += 1;
			if (opens > 1) return working.open(...args);
			const request = { error: new Error("disk error") };
			queueMicrotask(() => request.onerror());
			return request;
		},
	};
	const store = createIndexedDbStore(flaky);
	await expect(store.list()).rejects.toThrow("disk error");
	expect(await store.list()).toEqual([]);
});
