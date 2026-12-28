// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { getProject, setProject } from "#runtime/project";

test("getProject throws before defineExtension has stored a definition", () => {
	expect(() => getProject()).toThrow("defineExtension()");
});

test("getProject returns the definition once it is stored", () => {
	const definition = { items: [] };
	setProject(definition);
	expect(getProject()).toBe(definition);
});
