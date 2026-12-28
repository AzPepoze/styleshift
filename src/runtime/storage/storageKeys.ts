// Root storage keys (stored next to the domain's currentSettings, not inside it).
// Plain data with no imports, so the browser test tools can read it too.

export const STORAGE_VERSION = 1;

export const INTERNAL_STORAGE_KEYS = [
	"currentSettings",
	"defaultStyleShiftItems",
	"addOnItems",
	"enableExtension",
	"enableRealtimeExtension",
	"developerMode",
];

export const OPTIONAL_EXTERNAL_STORAGE_KEYS = [
	"saves",
	"activeSaveId",
	"activeSaveChanged",
	"storageVersion",
	"welcomeShown",
	"lastSeenVersion",
];

export const EXTERNAL_STORAGE_KEYS = [...INTERNAL_STORAGE_KEYS, ...OPTIONAL_EXTERNAL_STORAGE_KEYS];

// Root keys a theme file may write or read.
export const ALLOWED_STORAGE_KEYS = ["currentSettings", "addOnItems"];
