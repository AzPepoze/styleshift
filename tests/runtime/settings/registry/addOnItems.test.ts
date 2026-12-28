// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { resolveAddOnItems } from "#runtime/settings/registry/addOnItems";

const projectItems = () => [
	{ category: "Project", settings: [{ type: "checkbox", id: "A", name: "A", value: false }] },
];

test("a missing list gives a copy, so adding items never changes the project", () => {
	const project = projectItems();
	const items = resolveAddOnItems(undefined, project);
	expect(items).toEqual(project);
	items[0].settings.push({ type: "checkbox", id: "B" });
	items.push({ category: "New", settings: [] });
	expect(project).toEqual(projectItems());
});

test("an empty stored list stays empty", () => {
	expect(resolveAddOnItems([], projectItems())).toEqual([]);
});

test("a stored list is used as it is, and a broken one gives none", () => {
	const stored = [{ category: "Mine", settings: [] }];
	expect(resolveAddOnItems(stored, projectItems())).toBe(stored);
	expect(resolveAddOnItems("broken", projectItems())).toEqual([]);
});
