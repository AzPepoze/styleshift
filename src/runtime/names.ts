// The only place that builds names from the project id. Every class, id, event, global and storage key
// that another file or another extension could see comes from here.

import { projectVariablePrefix } from "../api/config";

export type StoreEvents = {
	install: string;
	save: string;
	checkInstall: string;
	checkExtension: string;
	ready: string;
	installStatus: string;
};

/** Store names a project may replace, so an existing store site keeps its event names. */
export type StoreNameOverrides = {
	events?: Partial<StoreEvents>;
	messageSource?: string;
};

export type StyleShiftNames = {
	cssPrefix: string;
	windowKey: string;
	eventPrefix: string;
	storageKey: string;
	uiIdAttribute: string;
	trustedTypesPolicyPrefix: string;
	storeEvents: StoreEvents;
	storeMessageSource: string;
};

const DEFAULT_STORE_EVENT_NAMES: Record<keyof StoreEvents, string> = {
	install: "install",
	save: "save",
	checkInstall: "checkInstall",
	checkExtension: "checkExtension",
	ready: "ready",
	installStatus: "installStatus",
};

// ============================
// Helpers
// ============================

function buildStoreEvents(eventPrefix: string, overrides: Partial<StoreEvents> = {}): StoreEvents {
	const defaults = Object.fromEntries(
		Object.entries(DEFAULT_STORE_EVENT_NAMES).map(([key, value]) => [key, `${eventPrefix}store:${value}`]),
	) as StoreEvents;
	return { ...defaults, ...overrides };
}

// ============================
// Main logic
// ============================

/** Builds every id-based name for one project. Two ids never produce the same name. */
export function buildNames(id: string, store: StoreNameOverrides = {}): StyleShiftNames {
	const cssPrefix = id;
	const eventPrefix = `${id}:`;
	return {
		cssPrefix,
		windowKey: id,
		eventPrefix,
		storageKey: id,
		uiIdAttribute: `${cssPrefix}-ui-id`,
		trustedTypesPolicyPrefix: `${id}-`,
		storeEvents: buildStoreEvents(eventPrefix, store.events),
		storeMessageSource: store.messageSource ?? `${cssPrefix}-extension`,
	};
}

/** The CSS variable a setting writes when it has no varCss: `--<project id>-<setting id>`, or `--<setting id>` when the project keeps that name. */
export function buildDefaultVarName(id: string, settingId: string, keepVariables: string[] = []): string {
	const keptName = `--${settingId}`;
	if (keepVariables.includes(keptName)) return keptName;
	return `${projectVariablePrefix(id)}${settingId}`;
}

declare global {
	// Replaced by esbuild `define` with the project's JSON config. Tests set it on globalThis.
	const STYLESHIFT_CONFIG: {
		id: string;
		name: string;
		keepVariables?: string[];
		store?: {
			origins: string[];
			api: string;
			url: string;
			discover: string;
			submit: string;
		} & StoreNameOverrides;
	};
}

export const names: StyleShiftNames = buildNames(STYLESHIFT_CONFIG.id, STYLESHIFT_CONFIG.store);

/** CSS variable names the project keeps from before the project-id prefix rule. */
export const projectKeepVariables: string[] = STYLESHIFT_CONFIG.keepVariables ?? [];

/** Display name from the project config, used in titles and text. */
export const projectName: string = STYLESHIFT_CONFIG.name;
