import { getProject } from "../project";
import { downloadFile } from "../helpers/extensionHelpers";
import { triggerSettingsUpdateBatch } from "../settings/engine/functions";
import { getSettingsList, updateStyleShiftItems } from "../settings/registry/items";
import type { Category, SettingValue } from "../settings/types/styleshiftTypes";
import {
	getRootValue,
	persistCachedDataToStorage,
	saveRootValue,
	suppressStoragePersistence,
} from "../storage/manager";
import { EXTERNAL_STORAGE_KEYS } from "../storage/storageKeys";
import { buildSaveFile, parseSaveFile, saveFileName } from "./saveFile";
import { removeScriptFields } from "./scriptFields";
import { STYLESHIFT_PROJECT_ID } from "./projectId";

// ============================
// Config
// ============================

export const PRESET_ID_PREFIX = "preset:";

// ============================
// Types
// ============================

export type SaveSource = "user" | "preset" | "store";
export type SaveSettings = Record<string, SettingValue>;

export type Save = {
	id: string;
	name: string;
	source: SaveSource;
	storeId?: string;
	settings: SaveSettings;
	items?: Category[];
	createdAt: number;
	updatedAt: number;
	previewImage?: string;
};

/** A preset the project ships with. Read from the project definition, never copied into storage. */
export type SavePreset = {
	id: string;
	name: string;
	settings: SaveSettings;
	items?: Category[];
	previewImage?: string;
};

/** What a new save is made from. */
export type SaveDraft = {
	name: string;
	settings: SaveSettings;
	items?: Category[];
	previewImage?: string;
	source?: SaveSource;
	storeId?: string;
};

// ============================
// Helpers
// ============================

function cloneJson<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

function cleanSaveName(name: string): string {
	const trimmed = name.trim();
	if (!trimmed) throw new Error("Save name cannot be empty.");
	return trimmed;
}

function requireStoredSave(saves: Save[], id: string): Save {
	const save = saves.find((item) => item.id === id);
	if (!save) throw new Error(`Save not found: ${id}`);
	return save;
}

// ============================
// Pure logic
// ============================

/** Presets first, then the saves the user made. */
export function listSaves(stored: Save[], presets: Save[]): Save[] {
	return [...presets, ...stored];
}

/** Turns the project's presets into saves with source "preset". */
export function presetSaves(presets: SavePreset[]): Save[] {
	return presets.map((preset) => ({
		id: PRESET_ID_PREFIX + preset.id,
		name: preset.name,
		source: "preset",
		settings: preset.settings,
		items: preset.items,
		previewImage: preset.previewImage,
		createdAt: 0,
		updatedAt: 0,
	}));
}

export function isPresetId(id: string): boolean {
	return id.startsWith(PRESET_ID_PREFIX);
}

export function findSave(saves: Save[], id: string): Save | undefined {
	return saves.find((save) => save.id === id);
}

/** "Ocean" becomes "Ocean 2" when "Ocean" is taken, then "Ocean 3", and so on. */
export function uniqueSaveName(name: string, saves: Save[]): string {
	const base = cleanSaveName(name);
	const taken = new Set(saves.map((save) => save.name));
	if (!taken.has(base)) return base;
	let number = 2;
	while (taken.has(`${base} ${number}`)) number++;
	return `${base} ${number}`;
}

/** Builds a new stored save with a unique name. */
export function makeSave(draft: SaveDraft, id: string, now: number, existing: Save[]): Save {
	const save: Save = {
		id,
		name: uniqueSaveName(draft.name, existing),
		source: draft.source ?? "user",
		settings: cloneJson(draft.settings),
		createdAt: now,
		updatedAt: now,
	};
	if (draft.items !== undefined) save.items = cloneJson(draft.items);
	if (draft.previewImage !== undefined) save.previewImage = draft.previewImage;
	if (draft.storeId !== undefined) save.storeId = draft.storeId;
	return save;
}

export function renameSaveIn(saves: Save[], id: string, name: string, now: number): Save[] {
	const save = requireStoredSave(saves, id);
	const others = saves.filter((item) => item.id !== id);
	const renamed: Save = { ...save, name: uniqueSaveName(name, others), updatedAt: now };
	return saves.map((item) => (item.id === id ? renamed : item));
}

/** The copy of any save (preset or stored) as a new user save. `all` holds every save for the name check. */
export function duplicateSaveRecord(source: Save, all: Save[], id: string, now: number): Save {
	return makeSave(
		{
			name: source.name,
			settings: source.settings,
			items: source.items,
			previewImage: source.previewImage,
			source: "user",
		},
		id,
		now,
		all,
	);
}

/** Overwrites the settings and custom items of a stored save with the current look. */
export function updateSaveIn(
	saves: Save[],
	id: string,
	look: { settings: SaveSettings; items: Category[] },
	now: number,
) {
	const save = requireStoredSave(saves, id);
	const updated: Save = { ...save, settings: cloneJson(look.settings), items: cloneJson(look.items), updatedAt: now };
	return saves.map((item) => (item.id === id ? updated : item));
}

export function removeSaveIn(saves: Save[], id: string): Save[] {
	requireStoredSave(saves, id);
	return saves.filter((save) => save.id !== id);
}

/**
 * The settings a load writes: every known setting, from the save, else the project defaults, else the built-in value.
 * Ids the project does not know are not in the result.
 */
export function resolveSettingsForLoad(
	look: Pick<Save, "settings">,
	defaults: SaveSettings,
	builtInValues: SaveSettings,
	knownIds: string[],
): SaveSettings {
	const settings: SaveSettings = {};
	for (const id of knownIds) {
		const value = look.settings[id] ?? defaults[id] ?? builtInValues[id];
		if (value !== undefined) settings[id] = value;
	}
	return settings;
}

// ============================
// Storage
// ============================

async function readStoredSaves(): Promise<Save[]> {
	const saves = await getRootValue("saves");
	return Array.isArray(saves) ? saves : [];
}

async function writeStoredSaves(saves: Save[]): Promise<void> {
	await saveRootValue("saves", saves, true);
}

async function setActiveSave(id: string | null): Promise<void> {
	await saveRootValue("activeSaveId", id, true);
	await saveRootValue("activeSaveChanged", false, true);
}

function assertStoredId(id: string): void {
	if (isPresetId(id)) throw new Error("Presets cannot be changed. Duplicate it to make a save.");
}

async function currentLook(): Promise<{ settings: SaveSettings; items: Category[] }> {
	const settings = (await getRootValue("currentSettings")) ?? {};
	const items = (await getRootValue("addOnItems")) ?? [];
	return { settings: cloneJson(settings), items: cloneJson(items) };
}

function builtInSettingValues(): { ids: string[]; values: SaveSettings } {
	const values: SaveSettings = {};
	for (const [id, setting] of Object.entries(getSettingsList())) {
		if (!("value" in setting) || EXTERNAL_STORAGE_KEYS.includes(id)) continue;
		values[id] = setting.value as SettingValue;
	}
	return { ids: Object.keys(values), values };
}

/** Every save: the project's presets first, then the stored ones. */
export async function listAllSaves(): Promise<Save[]> {
	return listSaves(await readStoredSaves(), presetSaves(getProject().presets ?? []));
}

export async function getActiveSaveId(): Promise<string | null> {
	return (await getRootValue("activeSaveId")) ?? null;
}

export async function getActiveSave(): Promise<Save | undefined> {
	const id = await getActiveSaveId();
	return id ? findSave(await listAllSaves(), id) : undefined;
}

/** True when a setting changed after the active save was loaded. */
export async function hasUnsavedChanges(): Promise<boolean> {
	return (await getRootValue("activeSaveChanged")) === true;
}

/** Saves the current look as a new save and makes it the active one. */
export async function createSave(name: string): Promise<Save> {
	const look = await currentLook();
	const save = makeSave({ name, ...look }, crypto.randomUUID(), Date.now(), await listAllSaves());
	await writeStoredSaves([...(await readStoredSaves()), save]);
	await setActiveSave(save.id);
	await persistCachedDataToStorage();
	return save;
}

/** Writes a look's custom items and settings to memory. Returns the setting ids it covers. */
async function writeLookToMemory(look: { settings: SaveSettings; items?: Category[] }): Promise<string[]> {
	// Copied: the settings UI edits these items in place, which must not change the save or the project.
	await saveRootValue("addOnItems", cloneJson(look.items ?? getProject().addOnItems ?? []), true);
	await updateStyleShiftItems();
	const builtIn = builtInSettingValues();
	const settings = resolveSettingsForLoad(look, getProject().defaults ?? {}, builtIn.values, builtIn.ids);
	await saveRootValue("currentSettings", settings, true);
	return builtIn.ids;
}

/** Replaces the look with the save's look in one storage write, then refreshes the page. */
export async function loadSave(id: string): Promise<Save> {
	const save = findSave(await listAllSaves(), id);
	if (!save) throw new Error(`Save not found: ${id}`);
	const ids = await writeLookToMemory(save);
	await setActiveSave(save.id);
	await persistCachedDataToStorage();
	await triggerSettingsUpdateBatch(ids);
	return save;
}

/**
 * True when the current look would be lost by loading another save: the active save changed, or,
 * with no active save, the settings or custom items differ from the project's defaults.
 */
export async function hasUnsavedLook(): Promise<boolean> {
	if ((await getActiveSaveId()) !== null) return (await getRootValue("activeSaveChanged")) === true;
	const settings = (await getRootValue("currentSettings")) ?? {};
	const builtIn = builtInSettingValues();
	const defaults = resolveSettingsForLoad({ settings: {} }, getProject().defaults ?? {}, builtIn.values, builtIn.ids);
	const settingsDiffer = builtIn.ids.some((id) => JSON.stringify(settings[id]) !== JSON.stringify(defaults[id]));
	const items = (await getRootValue("addOnItems")) ?? [];
	const itemsDiffer = JSON.stringify(items) !== JSON.stringify(getProject().addOnItems ?? []);
	return settingsDiffer || itemsDiffer;
}

/**
 * Shows a look on the page without any storage write. The returned function puts the page back as it was.
 * Nothing is persisted while the preview runs, so closing the tab leaves storage untouched.
 */
export async function beginSavePreview(look: {
	settings: SaveSettings;
	items?: Category[];
}): Promise<() => Promise<void>> {
	const original = {
		currentSettings: cloneJson((await getRootValue("currentSettings")) ?? {}),
		addOnItems: cloneJson((await getRootValue("addOnItems")) ?? []),
		activeSaveChanged: await getRootValue("activeSaveChanged"),
	};
	suppressStoragePersistence(true);
	const ids = await writeLookToMemory(look);
	await triggerSettingsUpdateBatch(ids);
	return async () => {
		await saveRootValue("currentSettings", original.currentSettings, true);
		await saveRootValue("addOnItems", original.addOnItems, true);
		await saveRootValue("activeSaveChanged", original.activeSaveChanged, true);
		await updateStyleShiftItems();
		suppressStoragePersistence(false);
		await triggerSettingsUpdateBatch(ids);
	};
}

export async function renameSave(id: string, name: string): Promise<void> {
	assertStoredId(id);
	await writeStoredSaves(renameSaveIn(await readStoredSaves(), id, name, Date.now()));
	await persistCachedDataToStorage();
}

/** Copies any save, preset or stored, as a new user save. */
export async function duplicateSave(id: string): Promise<Save> {
	const all = await listAllSaves();
	const source = findSave(all, id);
	if (!source) throw new Error(`Save not found: ${id}`);
	const copy = duplicateSaveRecord(source, all, crypto.randomUUID(), Date.now());
	await writeStoredSaves([...(await readStoredSaves()), copy]);
	await persistCachedDataToStorage();
	return copy;
}

/** Overwrites a stored save with the current look and makes it the active save. */
export async function updateSave(id: string): Promise<void> {
	assertStoredId(id);
	const look = await currentLook();
	await writeStoredSaves(updateSaveIn(await readStoredSaves(), id, look, Date.now()));
	await setActiveSave(id);
	await persistCachedDataToStorage();
}

export async function deleteSave(id: string): Promise<void> {
	assertStoredId(id);
	await writeStoredSaves(removeSaveIn(await readStoredSaves(), id));
	if ((await getActiveSaveId()) === id) await setActiveSave(null);
	await persistCachedDataToStorage();
}

/** Downloads one save as <name>.styleshift.json. Returns how many script fields were left out. */
export async function exportSave(id: string): Promise<{ fileName: string; removedScriptFields: number }> {
	const save = findSave(await listAllSaves(), id);
	if (!save) throw new Error(`Save not found: ${id}`);
	const { file, removedScriptFields } = buildSaveFile(save, STYLESHIFT_PROJECT_ID);
	const fileName = saveFileName(save.name);
	downloadFile(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }), fileName);
	return { fileName, removedScriptFields };
}

/** Adds a save made from data that came from outside: a file, a store item or a pasted theme. */
export async function addSaveFromData(draft: SaveDraft): Promise<Save> {
	const clean = { ...draft, items: draft.items ? removeScriptFields(draft.items).value : undefined };
	const save = makeSave(clean, crypto.randomUUID(), Date.now(), await listAllSaves());
	await writeStoredSaves([...(await readStoredSaves()), save]);
	await persistCachedDataToStorage();
	return save;
}

/** Reads a save file and adds it as a user save. Script fields are dropped. */
export async function importSave(file: File): Promise<{ save: Save; removedScriptFields: number }> {
	const parsed = parseSaveFile(await file.text(), STYLESHIFT_PROJECT_ID);
	const save = await addSaveFromData({
		name: parsed.name,
		settings: parsed.settings as SaveSettings,
		items: parsed.items,
		previewImage: parsed.previewImage,
		source: "user",
	});
	return { save, removedScriptFields: parsed.removedScriptFields };
}

/** Stores a store item as a save, or overwrites the save already made from that store item. */
export async function installStoreSave(item: {
	id: string;
	name: string;
	settings: SaveSettings;
	items?: Category[];
	previewImage?: string;
}): Promise<{ save: Save; removedScriptFields: number }> {
	const stripped = removeScriptFields(item.items ?? []);
	const stored = await readStoredSaves();
	const existing = stored.find((save) => save.storeId === item.id);
	if (!existing) {
		const save = makeSave(
			{
				name: item.name,
				settings: item.settings,
				items: stripped.value,
				previewImage: item.previewImage,
				source: "store",
				storeId: item.id,
			},
			crypto.randomUUID(),
			Date.now(),
			await listAllSaves(),
		);
		await writeStoredSaves([...stored, save]);
		await persistCachedDataToStorage();
		return { save, removedScriptFields: stripped.removed };
	}

	const updated: Save = {
		...existing,
		settings: cloneJson(item.settings),
		items: cloneJson(stripped.value),
		previewImage: item.previewImage,
		updatedAt: Date.now(),
	};
	await writeStoredSaves(stored.map((save) => (save.id === existing.id ? updated : save)));
	await persistCachedDataToStorage();
	return { save: updated, removedScriptFields: stripped.removed };
}

export async function findStoreSave(storeId: string): Promise<Save | undefined> {
	return (await readStoredSaves()).find((save) => save.storeId === storeId);
}
