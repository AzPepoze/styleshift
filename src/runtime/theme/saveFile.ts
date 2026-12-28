import type { Category } from "../settings/types/styleshiftTypes";
import type { Save } from "./saves";
import { removeScriptFields } from "./scriptFields";

// ============================
// Config
// ============================

// No "styleshift-" here: the build rewrites that token per project, so a file would not match across builds.
export const SAVE_FILE_FORMAT = "styleshift.save";
export const SAVE_FILE_VERSION = 1;
export const SAVE_FILE_EXTENSION = ".styleshift.json";

// ============================
// Types
// ============================

/** A file the user picked is not a save this project accepts. A user mistake, not a program error. */
export class SaveFileError extends Error {}

export type SaveFile = {
	format: typeof SAVE_FILE_FORMAT;
	version: typeof SAVE_FILE_VERSION;
	project: string;
	name: string;
	settings: Record<string, unknown>;
	items?: Category[];
	previewImage?: string;
};

export type ParsedSaveFile = {
	name: string;
	settings: Record<string, unknown>;
	items?: Category[];
	previewImage?: string;
	removedScriptFields: number;
};

// ============================
// Helpers
// ============================

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		throw new SaveFileError("This file is not valid JSON.");
	}
}

function checkHeader(data: Record<string, unknown>, projectId: string): void {
	if (data.format !== SAVE_FILE_FORMAT) throw new SaveFileError("This file is not a StyleShift save.");
	if (data.version !== SAVE_FILE_VERSION)
		throw new SaveFileError(`Unsupported save file version: ${String(data.version)}.`);
	if (data.project !== projectId) {
		throw new SaveFileError(`This save is for ${String(data.project)}, not for ${projectId}.`);
	}
}

function checkBody(data: Record<string, unknown>): void {
	if (typeof data.name !== "string" || !data.name.trim()) throw new SaveFileError("The save name is missing.");
	if (!isPlainObject(data.settings)) throw new SaveFileError("The save settings must be an object.");
	if (data.items !== undefined && !Array.isArray(data.items))
		throw new SaveFileError("The save items must be an array.");
	if (Array.isArray(data.items) && data.items.some((item: unknown) => !isPlainObject(item))) {
		throw new SaveFileError("Each save item must be an object.");
	}
	if (data.previewImage !== undefined && typeof data.previewImage !== "string") {
		throw new SaveFileError("The save preview image must be a string.");
	}
}

// ============================
// Main logic
// ============================

/** Builds the file for one save. Script fields are dropped; the count says how many. */
export function buildSaveFile(save: Save, projectId: string): { file: SaveFile; removedScriptFields: number } {
	const items = save.items ? removeScriptFields(save.items) : undefined;
	const file: SaveFile = {
		format: SAVE_FILE_FORMAT,
		version: SAVE_FILE_VERSION,
		project: projectId,
		name: save.name,
		settings: save.settings,
	};
	if (items) file.items = items.value;
	if (save.previewImage !== undefined) file.previewImage = save.previewImage;
	return { file, removedScriptFields: items?.removed ?? 0 };
}

/** The download name of a save file. Slashes and line breaks in the name are replaced. */
export function saveFileName(name: string): string {
	return `${name.replace(/[/\\\n\r]/g, "_")}${SAVE_FILE_EXTENSION}`;
}

/** Checks a save file's text and returns its content with script fields dropped. Throws a readable error. */
export function parseSaveFile(text: string, projectId: string): ParsedSaveFile {
	const data = parseJson(text);
	if (!isPlainObject(data)) throw new SaveFileError("This file is not a StyleShift save.");
	checkHeader(data, projectId);
	checkBody(data);

	const items = data.items === undefined ? undefined : removeScriptFields(data.items as Category[]);
	const parsed: ParsedSaveFile = {
		name: (data.name as string).trim(),
		settings: data.settings as Record<string, unknown>,
		removedScriptFields: items?.removed ?? 0,
	};
	if (items) parsed.items = items.value;
	if (data.previewImage !== undefined) parsed.previewImage = data.previewImage as string;
	return parsed;
}
