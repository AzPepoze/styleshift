import type { SettingValue } from "../runtime/settings/types/styleshiftTypes";
import type { AppCommand, BackgroundCommand } from "./commands";

export type PlatformKind = "extension" | "userScript";

export type StorageArea = {
	get(key: string): Promise<unknown>;
	set(key: string, value: unknown): Promise<void>;
	remove(key: string): Promise<void>;
	clear(): Promise<void>;
	onChanged(callback: (changes: Record<string, unknown>) => void): () => void;
};

export type RunUserCodeRequest = { code: string; settingId: string; value?: SettingValue };

export type RunUserCodeResult =
	{ ok: true } | { ok: false; reason: "unsupported" | "disabled" | "failed"; message?: string };

export interface Platform {
	kind: PlatformKind;
	isSettingsPage: boolean;
	version: string;
	assetUrl(path: string): string;
	storage: StorageArea;
	/** False when this copy was removed or replaced while the page stayed open. It must then do nothing more. */
	isActive(): boolean;
	send<T>(command: BackgroundCommand, data?: unknown): Promise<T>;
	onCommand(callback: (command: AppCommand) => void): () => void;
	importModule(name: "jszip" | "codemirror"): Promise<any>;
	createWorker(name: string): Promise<Worker | null>;
	runUserCode(request: RunUserCodeRequest): Promise<RunUserCodeResult>;
}

let currentPlatform: Platform | null = null;

export function setPlatform(platform: Platform): void {
	currentPlatform = platform;
}

export function getPlatform(): Platform {
	if (currentPlatform == null) {
		throw new Error("No platform is set. Call setPlatform() before using the platform.");
	}
	return currentPlatform;
}
