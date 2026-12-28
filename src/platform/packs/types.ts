// ============================
// Types
// ============================

/** Requests a pack sends to the background. The pack id comes from its token, never from the request. */
export type PackCommand =
	| "boot"
	| "storageGet"
	| "storageSet"
	| "storageRemove"
	| "storageClear"
	| "openSettingPage"
	| "getCommands"
	| "editCommands";

export type PackRequest = { token: string; command: PackCommand; data?: unknown };

/** The pack's own values the runtime reads from its wrapper arguments. */
export type PackRuntimeConfig = {
	id: string;
	name: string;
	version: string;
	storageKey: string;
	engineBase: string;
	/** The engine's base styles with the pack's names. */
	engineCss: string;
	assets: Record<string, string>;
	/** CSS variable names the pack keeps without its id in front. */
	keepVariables?: string[];
};

/** What every pack gets from the extension: the runtime, the base styles, and the extension URL its files are read from. */
export type EngineFiles = { runtimeText: string; css: string; base: string };

/** The shape a pack's runtime request answers with. */
export type PackReply = { ok: true; result: unknown } | { ok: false; error: string };
