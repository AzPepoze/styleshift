import type { StoreEvents } from "../runtime/names";
import type { SettingMoves } from "../runtime/settings/migrations";
import type { Category, SeparateCategory, SettingValue } from "../runtime/settings/types/styleshiftTypes";
import type { Tag } from "../runtime/theme/parser";
import type { Save, SavePreset, SaveSettings } from "../runtime/theme/saves";
import type { TutorialStep } from "../ui/tutorial/tutorialSteps";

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
	/** Builds the shared pack runtime (runtime/pack-runtime.js) that installed packs run on. */
	packs?: boolean;
	store?: StoreConfig;
	manifest?: Record<string, unknown>;
	/** CSS variable names the project keeps, such as "--accent". A setting whose id matches a kept name also keeps it as its default name. */
	keepVariables?: string[];
};

// ============================
// Types
// ============================

/** A save as a store describes it. */
export type StoreItem = {
	id: string;
	name: string;
	settings: SaveSettings;
	items?: Category[];
	previewImage?: string;
	images?: string[];
	ownerId?: string;
	downloads?: number;
	rating?: number | null;
	ratingCount?: number;
};

export type StoreSearch = {
	query: string;
	tag: string;
	offset: number;
	limit: number;
};

export type StorePage = {
	items: StoreItem[];
	total: number;
};

export type CreatorProfile = {
	id: string;
	displayName: string;
	avatarUrl: string;
	profileUrl: string;
};

/** Where a project's saves come from besides the user. Without one, the Theme Manager has no store. */
export type ThemeSource = {
	/** Sites allowed to send store events to the page. */
	origins: string[];
	search(request: StoreSearch): Promise<StorePage>;
	fetchTags(): Promise<Tag[]>;
	fetchItem(id: string): Promise<StoreItem | null>;
	fetchCreator(ownerId: string): Promise<CreatorProfile | null>;
	themeUrl(id: string): string;
	previewUrl(id: string): string;
	/** The store page that previews a save sent in the URL. */
	previewPageUrl(): string;
	reportDownload?(id: string): Promise<void>;
	openStore(): void;
	openSubmit?(): void;
};

/** Mounts a preview of a save into target. Returns the cleanup. */
export type ThemePreview = (
	target: HTMLElement,
	props: { settings: Record<string, SettingValue>; backgroundImage?: string },
) => () => void;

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
	/** Saves the project ships with. They show in the Theme Manager and are never copied into storage. */
	presets?: SavePreset[];
	migrations?: SettingMoves;
	/** Runs once on storage that has no storageVersion 1. Gets the stored root data, returns the new root data. */
	migrateStorage?: (stored: Record<string, unknown>) => Record<string, unknown>;
	tutorial?: ProjectTutorial;
	themePreview?: ThemePreview;
	themeSource?: ThemeSource;
	hooks?: ProjectHooks;
};

export type { Save, SavePreset, SettingMoves };
