// @ts-nocheck
import { afterAll, beforeEach, expect, mock, test } from "bun:test";

// ============================
// Fake platform storage and project services
// ============================

// Other test files mock the storage manager for the whole run, so this file uses its own in-memory root store.
mock.restore();
afterAll(() => mock.restore());

const roots = {};
let writes = 0;
const storageFake = {
	getRootValue: async (key) => roots[key],
	saveRootValue: async (key, value) => {
		roots[key] = value;
		return true;
	},
	persistCachedDataToStorage: async () => {
		writes++;
		return true;
	},
};
mock.module("#runtime/storage/manager", () => ({
	...storageFake,
	cachedStorageData: roots,
	EXTERNAL_STORAGE_KEYS: [],
	initializeStorageConnection: async () => {},
	suppressStoragePersistence: () => {},
	saveToStorage: async () => true,
	saveUserSetting: async () => true,
	getUserSetting: async () => null,
	getFromStorage: async (key) => roots[key] ?? null,
	wipeAllExtensionStorage: async () => {},
}));

mock.module("#runtime/helpers/notifications", () => ({
	createError: async () => {},
	createNotification: async () => {},
	createWarning: async () => {},
	createSuccess: async () => {},
}));
mock.module("#runtime/settings/registry/items", () => ({
	getSettingsList: () => ({
		ControlPanelTextColor: { value: "#000000" },
		MainThemeColor: { value: "#ff0000" },
	}),
	updateStyleShiftItems: async () => {},
}));
mock.module("#runtime/settings/engine/functions", () => ({ triggerSettingsUpdateBatch: async () => {} }));
mock.module("#shared/logger", () => ({ logger: { debug() {}, info() {}, warn() {}, error() {} } }));

const { setProject } = await import("#runtime/project");
const storage = await import("#runtime/storage/manager");
const saves = await import("#runtime/theme/saves");

// ============================
// Helpers
// ============================

const NOW = 100;

function record(id, name, settings, extra = {}) {
	return { id, name, source: "user", settings, createdAt: NOW, updatedAt: NOW, ...extra };
}

function fileFor(project, name, extra = {}) {
	return new File(
		[JSON.stringify({ format: "styleshift.save", version: 1, project, name, settings: {}, ...extra })],
		"x.styleshift.json",
	);
}

async function savedList() {
	return (await storage.getRootValue("saves")) ?? [];
}

beforeEach(async () => {
	for (const key of Object.keys(roots)) delete roots[key];
	Object.assign(roots, { currentSettings: { ControlPanelTextColor: "#111111", MainThemeColor: "#222222" } });
	setProject({ items: [], defaults: { ControlPanelTextColor: "#333333" } });
	writes = 0;
});

// ============================
// Pure logic
// ============================

test("uniqueSaveName adds a number when the name is taken", () => {
	const existing = [record("a", "Ocean", {}), record("b", "Ocean 2", {})];
	expect(saves.uniqueSaveName("Ocean", existing)).toBe("Ocean 3");
	expect(saves.uniqueSaveName("  Forest ", existing)).toBe("Forest");
	expect(() => saves.uniqueSaveName("  ", existing)).toThrow("Save name cannot be empty.");
});

test("listSaves puts presets first", () => {
	const presets = saves.presetSaves([{ id: "clean", name: "Clean", settings: {} }]);
	const listed = saves.listSaves([record("a", "Ocean", {})], presets);
	expect(listed.map((save) => save.id)).toEqual(["preset:clean", "a"]);
	expect(presets[0]).toMatchObject({ id: "preset:clean", source: "preset", name: "Clean" });
});

test("makeSave copies the settings and gives a unique name", () => {
	const settings = { MainThemeColor: "#123456" };
	const save = saves.makeSave({ name: "Ocean", settings }, "new", NOW, [record("a", "Ocean", {})]);
	expect(save).toMatchObject({ id: "new", name: "Ocean 2", source: "user", createdAt: NOW, updatedAt: NOW });
	settings.MainThemeColor = "#000000";
	expect(save.settings.MainThemeColor).toBe("#123456");
});

test("renameSaveIn renames with a unique name and refuses unknown ids", () => {
	const list = [record("a", "Ocean", {}), record("b", "Forest", {})];
	const renamed = saves.renameSaveIn(list, "b", "Ocean", 200);
	expect(renamed[1]).toMatchObject({ name: "Ocean 2", updatedAt: 200 });
	expect(() => saves.renameSaveIn(list, "zzz", "X", 200)).toThrow("Save not found: zzz");
});

test("duplicateSaveRecord copies a preset as a user save with a new id", () => {
	const preset = saves.presetSaves([{ id: "clean", name: "Clean", settings: { A: 1 } }])[0];
	const copy = saves.duplicateSaveRecord(preset, [preset], "copy", NOW);
	expect(copy).toMatchObject({ id: "copy", name: "Clean 2", source: "user", settings: { A: 1 } });
});

test("updateSaveIn overwrites the look and removeSaveIn drops the save", () => {
	const list = [record("a", "Ocean", { A: 1 }, { items: [] })];
	const updated = saves.updateSaveIn(list, "a", { settings: { A: 2 }, items: [{ label: "L" }] }, 300);
	expect(updated[0]).toMatchObject({ settings: { A: 2 }, items: [{ label: "L" }], updatedAt: 300 });
	expect(saves.removeSaveIn(list, "a")).toEqual([]);
});

test("resolveSettingsForLoad takes the save, then defaults, then built-in values, and ignores unknown ids", () => {
	const save = record("a", "Ocean", { Mine: "x", Known: "save" });
	const settings = saves.resolveSettingsForLoad(
		save,
		{ Known: "default", Other: "default" },
		{ Built: "builtin", Known: "builtin" },
		["Known", "Other", "Built"],
	);
	expect(settings).toEqual({ Known: "save", Other: "default", Built: "builtin" });
});

// ============================
// Storage
// ============================

test("createSave names a new save from the current look and makes it active", async () => {
	const first = await saves.createSave("Ocean");
	const second = await saves.createSave("Ocean");
	expect(first.name).toBe("Ocean");
	expect(second.name).toBe("Ocean 2");
	expect(first.settings).toEqual({ ControlPanelTextColor: "#111111", MainThemeColor: "#222222" });
	expect(await saves.getActiveSaveId()).toBe(second.id);
	expect(await saves.hasUnsavedChanges()).toBe(false);
});

test("loadSave writes storage once, restores defaults and ignores unknown setting ids", async () => {
	await storage.saveRootValue("saves", [record("s1", "Ocean", { ControlPanelTextColor: "#444444", NotASetting: "x" })]);
	writes = 0;
	await saves.loadSave("s1");

	expect(writes).toBe(1);
	const current = await storage.getRootValue("currentSettings");
	expect(current).toEqual({ ControlPanelTextColor: "#444444", MainThemeColor: "#ff0000" });
	expect(await saves.getActiveSaveId()).toBe("s1");
});

test("editing custom items after a load does not change the save", async () => {
	const items = [{ category: "Mine", settings: [] }];
	await storage.saveRootValue("saves", [record("s1", "Ocean", {}, { items })]);
	await saves.loadSave("s1");

	(await storage.getRootValue("addOnItems")).push({ category: "Added later", settings: [] });
	expect((await savedList())[0].items).toEqual([{ category: "Mine", settings: [] }]);
});

test("updateSave overwrites the stored save and clears the changed flag", async () => {
	await storage.saveRootValue("saves", [record("s1", "Ocean", { ControlPanelTextColor: "#444444" })]);
	await saves.loadSave("s1");
	expect(await saves.hasUnsavedChanges()).toBe(false);

	await storage.saveRootValue("currentSettings", { ControlPanelTextColor: "#444444", MainThemeColor: "#010101" });
	await saves.updateSave("s1");
	expect(await saves.hasUnsavedChanges()).toBe(false);
	expect((await savedList())[0].settings.MainThemeColor).toBe("#010101");
});

test("presets come from the definition and are never copied into storage", async () => {
	setProject({
		items: [],
		defaults: { ControlPanelTextColor: "#333333" },
		presets: [{ id: "clean", name: "Clean", settings: { ControlPanelTextColor: "#ffffff" } }],
	});
	const all = await saves.listAllSaves();
	expect(all[0]).toMatchObject({ id: "preset:clean", source: "preset" });
	expect(await savedList()).toEqual([]);

	writes = 0;
	await saves.loadSave("preset:clean");
	expect(writes).toBe(1);
	expect((await storage.getRootValue("currentSettings")).ControlPanelTextColor).toBe("#ffffff");

	await expect(saves.renameSave("preset:clean", "X")).rejects.toThrow("Presets cannot be changed");
	await expect(saves.deleteSave("preset:clean")).rejects.toThrow("Presets cannot be changed");
	const copy = await saves.duplicateSave("preset:clean");
	expect(copy).toMatchObject({ name: "Clean 2", source: "user" });
	expect((await savedList()).map((save) => save.id)).toEqual([copy.id]);
});

test("deleting the active save clears the active id", async () => {
	const save = await saves.createSave("Ocean");
	await saves.deleteSave(save.id);
	expect(await saves.getActiveSaveId()).toBeNull();
	expect(await savedList()).toEqual([]);
});

test("importSave refuses a file for another project", async () => {
	await expect(saves.importSave(fileFor("other", "Ocean"))).rejects.toThrow(
		"This save is for other, not for test-project.",
	);
});

test("importSave adds a unique user save and drops script fields at depth", async () => {
	await saves.createSave("Ocean");
	const file = fileFor("test-project", "Ocean", {
		items: [{ label: "X", settings: [{ id: "B", uiFunction: "x", nested: { setupFunction: "y" } }] }],
	});
	const result = await saves.importSave(file);
	expect(result.removedScriptFields).toBe(2);
	expect(result.save).toMatchObject({ name: "Ocean 2", source: "user" });
	expect(JSON.stringify(await savedList())).not.toContain("Function");
});

test("installStoreSave stores a store item once and replaces it on the next install", async () => {
	const item = { id: "st1", name: "Store Look", settings: { MainThemeColor: "#abcdef" }, items: [] };
	const first = await saves.installStoreSave(item);
	const second = await saves.installStoreSave({ ...item, settings: { MainThemeColor: "#fedcba" } });
	expect(second.save.id).toBe(first.save.id);
	expect(await savedList()).toHaveLength(1);
	expect((await savedList())[0]).toMatchObject({ source: "store", storeId: "st1" });
	expect((await savedList())[0].settings.MainThemeColor).toBe("#fedcba");
});

test("a fresh install has no unsaved look", async () => {
	Object.assign(roots, {
		currentSettings: { ControlPanelTextColor: "#333333", MainThemeColor: "#ff0000" },
		addOnItems: [],
	});
	expect(await saves.hasUnsavedLook()).toBe(false);
});

test("with no active save, a changed setting is an unsaved look", async () => {
	Object.assign(roots, {
		currentSettings: { ControlPanelTextColor: "#444444", MainThemeColor: "#ff0000" },
		addOnItems: [],
	});
	expect(await saves.hasUnsavedLook()).toBe(true);
});

test("with no active save, custom items are an unsaved look", async () => {
	Object.assign(roots, {
		currentSettings: { ControlPanelTextColor: "#333333", MainThemeColor: "#ff0000" },
		addOnItems: [{ label: "Mine", settings: [] }],
	});
	expect(await saves.hasUnsavedLook()).toBe(true);
});

test("with an active save, only a change after loading it is an unsaved look", async () => {
	roots.saves = [record("s1", "Ocean", {})];
	roots.activeSaveId = "s1";
	roots.activeSaveChanged = false;
	expect(await saves.hasUnsavedLook()).toBe(false);
	roots.activeSaveChanged = true;
	expect(await saves.hasUnsavedLook()).toBe(true);
});

test("a live preview writes nothing, and its restore puts the page back as it was", async () => {
	const before = structuredClone(roots.currentSettings);
	const restore = await saves.beginSavePreview({ settings: { ControlPanelTextColor: "#999999" } });
	expect(writes).toBe(0);
	expect(roots.currentSettings.ControlPanelTextColor).toBe("#999999");
	expect(roots.activeSaveId).toBeUndefined();

	await restore();
	expect(roots.currentSettings).toEqual(before);
	expect(writes).toBe(0);
});
