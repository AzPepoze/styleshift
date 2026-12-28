import type { Component } from "svelte";
import type { StoreEvents } from "../runtime/names";
import type { SettingMoves } from "../runtime/settings/migrations";
import type { Theme } from "../runtime/theme/manager";
import type { TutorialStep } from "../ui/tutorial/tutorialSteps";
import type { Category, SeparateCategory, SettingValue } from "../runtime/settings/types/styleshiftTypes";

// ============================
// Config
// ============================

export type StoreConfig = {
	/** Sites allowed to send theme install, save and check events to the page. */
	origins: string[];
	/** Base URL of the store API. */
	api: string;
	/** Base URL of the store website. */
	url: string;
	/** URL of the store's discover page. */
	discover: string;
	/** URL of the page where users submit a theme. */
	submit: string;
	/** Event names the store page listens for, when the store already uses other names. */
	events?: Partial<StoreEvents>;
	/** The source string the store page expects on its messages, when it is not the default. */
	messageSource?: string;
};

/** Build-time project description, read from styleshift.config.ts. */
export type StyleShiftConfig = {
	id: string;
	name: string;
	version: string;
	description?: string;
	matches: string[];
	/** Project code: a file that calls defineExtension. Use exactly one of entry or data. */
	entry?: string;
	/** JSON file with { items, defaults?, presets? } for a project without code. Use exactly one of entry or data. */
	data?: string;
	runAt?: "document_start" | "document_idle";
	allFrames?: boolean;
	workers?: Record<string, string>;
	assets?: string;
	store?: StoreConfig;
	manifest?: Record<string, unknown>;
};

// ============================
// Definition
// ============================

export type ThemeSource = {
	origins: string[];
	previewUrl(id: string): string;
	fetchTheme(id: string): Promise<unknown>;
	reportDownload?(id: string): Promise<void>;
	openStore(): void;
	openSubmit?(): void;
};

export type ProjectHooks = {
	/** Return false to stop the boot. */
	beforeStart?: () => boolean | Promise<boolean>;
	/** Runs after the UI and settings are ready. */
	onReady?: () => void | Promise<void>;
};

export type ProjectTutorial = {
	steps?: TutorialStep[];
	openSettingsHint?: { selector?: string; text: string };
	celebrationMessage?: string;
};

export type ExtensionDefinition = {
	items: (Category | SeparateCategory)[];
	addOnItems?: Category[];
	developerItems?: Category[];
	defaults?: Record<string, SettingValue>;
	presets?: Theme[];
	migrations?: SettingMoves;
	tutorial?: ProjectTutorial;
	themePreview?: Component;
	themeSource?: ThemeSource;
	hooks?: ProjectHooks;
};

export type { Theme, SettingMoves };
