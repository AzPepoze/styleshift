// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.

/** An in-memory PackStore for tests. */
export function memoryStore(installed = []) {
	const packs = new Map(installed.map((pack) => [pack.id, pack]));
	return {
		get: async (id) => packs.get(id),
		list: async () => [...packs.values()],
		put: async (pack) => void packs.set(pack.id, pack),
		remove: async (id) => void packs.delete(id),
	};
}

/** An installed pack with its origin and token. Fields in `fields` replace the defaults. */
export function installedPack(id, token, fields = {}) {
	return {
		id,
		token,
		repo: "local",
		ownerId: 0,
		repoId: 0,
		enabled: true,
		...fields,
		pack: { id, name: id, version: "1.0.0", matches: [], runAt: "document_idle", allFrames: false },
	};
}

/** A pack file that parsePack accepts, with the given id. */
export function packData(id) {
	return {
		format: 1,
		id,
		name: id,
		version: "1.0.0",
		runtime: "^1.0.0",
		matches: ["https://example.com/*"],
		runAt: "document_idle",
		allFrames: false,
		code: "console.log(1);",
	};
}
