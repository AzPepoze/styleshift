// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { afterEach, expect, mock, test } from "bun:test";

const stored = {};
const platform = {
	storage: {
		remove: async (key) => void delete stored[key],
		clear: async () => {
			throw new Error("clear must not be called");
		},
	},
};

mock.module("#platform/platform", () => ({
	setPlatform: () => {},
	getPlatform: () => platform,
}));
mock.module("#runtime/helpers/notifications", () => ({
	createError: () => {},
	createWarning: () => {},
	createSuccess: () => {},
	createNotification: async () => {},
}));
const { wipeAllExtensionStorage } = await import("#runtime/storage/manager");

afterEach(() => {
	for (const key of Object.keys(stored)) delete stored[key];
});

test("wipe removes this project's data and leaves other projects and packs", async () => {
	Object.assign(stored, { "test-project": { own: 1 }, "other-project": { kept: 1 }, "pack:notes": { kept: 1 } });
	await wipeAllExtensionStorage();
	expect(Object.keys(stored)).toEqual(["other-project", "pack:notes"]);
});
