declare const PACK_FORMAT = 1;
declare const RUN_AT_VALUES: readonly ["document_start", "document_idle"];
declare const SHORTCUT_COMMANDS: readonly ["toggle_enable", "toggle_settings", "toggle_customize", "toggle_dev_mode"];
/**
 * Utility for interacting with the browser's LocalStorage with automatic JSON serialization and error handling.
 */
export declare const localStorageUtil: {
	/**
	 * Retrieves and parses a value from LocalStorage.
	 *
	 * @template T
	 * @param {string} key - The key of the item to retrieve.
	 * @param {T | null} [defaultValue=null] - The value to return if the key is not found or parsing fails.
	 * @returns {T | null} The parsed value or defaultValue.
	 *
	 * @example
	 * const settings = localStorageUtil.get("userSettings", { theme: "dark" });
	 */
	get: <T>(key: string, defaultValue?: T | null) => T | null;
	/**
	 * Serializes and saves a value to LocalStorage.
	 *
	 * @template T
	 * @param {string} key - The key to save the item under.
	 * @param {T} value - The value to save.
	 *
	 * @example
	 * localStorageUtil.set("userSettings", { theme: "light" });
	 */
	set: <T>(key: string, value: T) => void;
	/**
	 * Removes an item from LocalStorage.
	 *
	 * @param {string} key - The key of the item to remove.
	 *
	 * @example
	 * localStorageUtil.remove("userSettings");
	 */
	remove: (key: string) => void;
};
export declare const logger: {
	log: (level: string, category: string, ...args: any[]) => void;
	info: (category: string, ...args: any[]) => void;
	debug: (category: string, ...args: any[]) => void;
	error: (category: string, ...args: any[]) => void;
	warn: (category: string, ...args: any[]) => void;
};
export declare enum SettingType {
	Text = "text",
	SubText = "subText",
	Button = "button",
	Checkbox = "checkbox",
	NumberSlide = "numberSlide",
	Dropdown = "dropdown",
	Color = "color",
	TextInput = "textInput",
	ImageInput = "imageInput",
	PreviewImage = "previewImage",
	Custom = "custom",
	CombineSetting = "combineSetting",
	ConditionSetting = "conditionSetting",
	KeyboardShortcuts = "keyboardShortcuts",
	Group = "group",
	SelectorInput = "selectorInput",
}
/**
 * Binds the appropriate update logic to a setting based on its type.
 */
export declare function attachBehaviorToSetting(setting: Setting): Promise<any>;
/**
 * Shows a red error notification that closes itself after ten seconds.
 *
 * @param {any} content - The error or message to show. A thrown object uses its message.
 * @returns {Promise<object>} Handle: setIcon, setIconColor, setContent, setTitle, close.
 *
 * @example
 * try {
 *   await importStyleShiftJsonText(json);
 * } catch (error) {
 *   await createError(error);
 * }
 * // result: a red error toast that closes after ten seconds
 */
export declare function createError(content: any): Promise<{
	setIcon: (newIcon: string) => void;
	setIconColor: (newColor: string) => void;
	setContent: (val: unknown) => void;
	setTitle: (newTitle: string) => void;
	close: () => Promise<void>;
}>;
/**
 * Shows a short notification in the extension's UI to tell the user something.
 *
 * @param {object} options - Notification: icon, iconColor, title, content, timeout and variant.
 * @returns {Promise<object>} Handle: setIcon, setIconColor, setContent, setTitle, close.
 *
 * @example
 * const toast = await createNotification({ title: "Update", content: "Settings saved!" });
 * toast.setContent("Saved to your profile!");
 * toast.close();
 * // result: a handle to update or close the notification
 */
export declare function createNotification({
	icon,
	iconColor,
	title,
	content,
	timeout,
	variant,
}: {
	icon?: any;
	iconColor?: string;
	title?: string;
	content?: string;
	timeout?: number;
	variant?: string;
}): Promise<{
	setIcon: (newIcon: string) => void;
	setIconColor: (newColor: string) => void;
	setContent: (val: unknown) => void;
	setTitle: (newTitle: string) => void;
	close: () => Promise<void>;
}>;
/**
 * Shows a green success notification that closes itself after three seconds.
 *
 * @param {string} content - The success message to show.
 * @returns {Promise<object>} Handle: setIcon, setIconColor, setContent, setTitle, close.
 *
 * @example
 * await createSuccess("Theme applied!");
 * // result: a green success toast
 */
export declare function createSuccess(content: string): Promise<{
	setIcon: (newIcon: string) => void;
	setIconColor: (newColor: string) => void;
	setContent: (val: unknown) => void;
	setTitle: (newTitle: string) => void;
	close: () => Promise<void>;
}>;
/**
 * Shows an orange warning notification that closes itself after five seconds.
 *
 * @param {string} content - The warning message to show.
 * @returns {Promise<object>} Handle: setIcon, setIconColor, setContent, setTitle, close.
 *
 * @example
 * await createWarning("This theme needs a feature that is turned off.");
 * // result: an orange warning toast
 */
export declare function createWarning(content: string): Promise<{
	setIcon: (newIcon: string) => void;
	setIconColor: (newColor: string) => void;
	setContent: (val: unknown) => void;
	setTitle: (newTitle: string) => void;
	close: () => Promise<void>;
}>;
/** Declares the project's build and browser settings. Returns the config unchanged after checking the id and the source. */
export declare function defineConfig(config: StyleShiftConfig): StyleShiftConfig;
/** Declares the project and starts it on the page. Call once from the project entry. */
export declare function defineExtension(definition: ExtensionDefinition): void;
/**
 * Returns the page body element, waiting until it exists. Use it in scripts that run early.
 *
 * @returns {Promise<HTMLElement>} The page body element, once it is available.
 *
 * @example
 * const body = await getDocumentBody();
 * body.classList.add("styleshift-ready");
 * // result: the <body> element with your class added
 */
export declare function getDocumentBody(): Promise<HTMLElement>;
/**
 * Returns the page head element, waiting until it exists. Use it to add styles or meta tags.
 *
 * @returns {Promise<HTMLElement>} The page head element, once it is available.
 *
 * @example
 * const head = await getDocumentHead();
 * head.append(styleTag);
 * // result: the <head> element now holding your style
 */
export declare function getDocumentHead(): Promise<HTMLElement>;
export declare function getFromStorage(key: string): Promise<any>;
export declare function getRootValue(key?: string): Promise<any>;
export declare function getSettingById(id: string): Setting | undefined;
/** Checks an unknown value against the pack format. Throws an error naming the failing path. */
export declare function parsePack(value: unknown): StyleShiftPack;
export declare function saveToStorage(key: string, value: any, delayPersistence?: boolean): Promise<boolean>;
/**
 * Displays an alert dialog with a message and OK button.
 */
export declare function showAlert(
	message: string,
	title?: string,
	options?: {
		okLabel?: string;
		okColor?: string;
		align?: "left" | "center" | "right";
	},
): Promise<void>;
/**
 * Displays a selection dialog with multiple buttons.
 * @returns {Promise<string | null>} The label of the clicked button or null if cancelled.
 */
export declare function showSelection(
	message: string,
	title?: string,
	buttons?: {
		label: string;
		color?: string;
		description?: string;
	}[],
	options?: {
		align?: "left" | "center" | "right";
		vertical?: boolean;
	},
): Promise<string | null>;
/**
 * Displays a confirmation dialog to the user.
 */
export declare function showUserConfirmation(
	message: string,
	title?: string,
	options?: {
		confirmLabel?: string;
		cancelLabel?: string;
		confirmColor?: string;
		cancelColor?: string;
		align?: "left" | "center" | "right";
	},
): Promise<boolean>;
/**
 * Displays a prompt dialog with an input field to the user.
 */
export declare function showUserPrompt(
	title?: string,
	placeholder?: string,
	value?: string,
	options?: {
		content?: string;
		multiline?: boolean;
	},
): Promise<string | null>;
/**
 * Waits for a set number of milliseconds. Use it to pause before retrying or checking the page.
 *
 * @param {number} delay - How long to wait in milliseconds.
 * @returns {Promise<void>} Resolves after the delay has passed.
 *
 * @example
 * await sleep(500);
 * const player = document.querySelector("#movie_player");
 */
export declare function sleep(delay: number): Promise<void>;
/** Starts the project boot and reports a failure as an error notification. */
export declare function startExtension(): Promise<void>;
/**
 * Triggers an update for a specific setting.
 */
export declare function triggerSettingUpdate(settingId: string, silent?: boolean): Promise<void>;
/**
 * Waits for an element that matches a selector to appear, so late-loading parts are safe to use.
 *
 * @param {string} selector - The CSS selector to look for, such as "#movie_player".
 * @param {number} [timeout] - Milliseconds to wait before giving up; omit it to wait forever.
 * @returns {Promise<HTMLElement | null>} The matching element, or null when the time runs out.
 *
 * @example
 * const player = await waitForElement("#movie_player", 10000);
 * player.classList.add("styleshift-active");
 * // result: the player element, or null after 10 seconds
 */
export declare function waitForElement(selector: string, timeout?: number): Promise<HTMLElement | null>;
export type BaseSetting = {
	hoverPreview?:
		| false
		| {
				selectors: string[];
		  };
	lock?: {
		condition: boolean;
		message?: string;
	};
	require?: SettingRequirements;
	/** Hide the setting instead of showing a warning while `require` is unmet. */
	hideWhenUnmet?: boolean;
	quickCustomize?: QuickCustomizeData;
};
export type Category = {
	category: string | CategoryNameWithIcon;
	rainbow?: boolean;
	layout?: "list" | "grid";
	selector?: string;
	editable?: boolean;
	settings: Setting[];
	highlightColor?: string;
};
export type CategoryNameWithIcon = {
	icon: string;
	label: string;
};
export type Color_obj = {
	hex: string;
	alpha: number;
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
export type JsonObject = {
	[key: string]: JsonValue;
};
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
export type PackData = {
	items: PackItem[];
	defaults?: Record<string, SettingValue>;
	presets?: SavePreset[];
};
export type PackItem = Category | SeparateCategory;
export type PersistedCategory = Omit<Category, "settings" | "editable" | "highlightColor"> & {
	settings: PersistedSetting[];
};
export type PersistedOption = Omit<Option$1, "enableFunction" | "disableFunction"> & {
	enableFunction?: string;
	disableFunction?: string;
};
export type PersistedPreset = PersistedStyleShiftData & {
	themeId?: string;
	themeName?: string;
};
export type PersistedSetting = {
	[T in SettingKind]: PersistedSettingMember<T>;
}[SettingKind];
export type PersistedSettingRequirementValue = PersistedSettingValue | PersistedSettingValue[];
export type PersistedSettingRequirements = Record<string, PersistedSettingRequirementValue>;
export type PersistedSettingValue = JsonValue;
export type PersistedSettings = Record<string, JsonValue>;
export type PersistedStyleShiftData = {
	currentSettings?: PersistedSettings;
	addOnItems?: PersistedCategory[];
};
export type ProjectHooks = {
	/** Return false to stop the boot. */
	beforeStart?: () => boolean | Promise<boolean>;
	/** Runs after the UI and settings are ready. */
	onReady?: () => void | Promise<void>;
};
export type ProjectTutorial = {
	steps?: TutorialStep[];
	openSettingsHint?: {
		selector?: string;
		text: string;
	};
	celebrationMessage?: string;
};
export type QuickCustomizeData = {
	selector: string;
	mode: QuickCustomizeMode;
	metadata: QuickCustomizeMetadata;
};
export type QuickCustomizeMetadata = {
	basicStyles: Record<string, string>;
	enabledStyles: Record<string, boolean>;
};
export type QuickCustomizeMode = "basic" | "advanced";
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
export type SaveSettings = Record<string, SettingValue>;
export type SeparateCategory = {
	isHeader: boolean;
	label: string;
};
export type Setting = (
	| {
			type: "text";
			id?: string;
			html: string;
			align?: "left" | "center" | "right";
			color?: string;
			fontSize?: number;
			editable?: boolean;
	  }
	| {
			type: "subText";
			id?: string;
			text: string;
			align?: "left" | "center" | "right";
			color?: string;
			fontSize?: number;
			editable?: boolean;
	  }
	| {
			type: "button";
			id?: string;
			name: string;
			description?: string;
			icon?: string;
			iconSize?: number;
			iconScale?: number;
			align?: "left" | "center" | "right";
			color?: string;
			fontSize?: number;
			clickFunction?: string | SettingAction;
			editable?: boolean;
	  }
	| {
			type: "checkbox";
			id: string;
			name: string;
			description?: string;
			value: boolean;
			constantCss?: string;
			setupFunction?: string | SettingAction;
			updateFunction?: string | SettingValueCallback<boolean>;
			enableCss?: string;
			enableFunction?: string | SettingAction;
			disableCss?: string;
			disableFunction?: string | SettingAction;
			editable?: boolean;
	  }
	| {
			type: "numberSlide";
			id: string;
			name: string;
			description?: string;
			min?: number;
			max?: number;
			step?: number;
			value: number;
			unit?: string;
			/** CSS variable this setting writes. Must start with `--<project id>-` or be listed in keepVariables. Without it, the setting writes `--<project id>-<setting id>`. */
			varCss?: string;
			constantCss?: string | SettingCssCallback;
			setupFunction?: string | SettingAction;
			updateFunction?: string | SettingValueCallback<number>;
			editable?: boolean;
	  }
	| {
			type: "dropdown";
			id: string;
			name: string;
			description?: string;
			value: string;
			constantCss?: string;
			setupFunction?: string | SettingAction;
			updateFunction?: string | SettingValueCallback<string>;
			options: Option$1[];
			editable?: boolean;
	  }
	| {
			type: "color";
			id: string;
			name: string;
			description?: string;
			showAlphaSlider?: boolean;
			value: string;
			/** CSS variable this setting writes. Must start with `--<project id>-` or be listed in keepVariables. Without it, the setting writes `--<project id>-<setting id>`. */
			varCss?: string;
			constantCss?: string | SettingCssCallback;
			setupFunction?: string | SettingAction;
			updateFunction?: string | SettingValueCallback<string>;
			editable?: boolean;
	  }
	| {
			type: "textInput";
			id: string;
			name: string;
			description?: string;
			value: string;
			constantCss?: string | SettingCssCallback;
			updateFunction?: string | SettingValueCallback<string>;
			editable?: boolean;
	  }
	| {
			type: "imageInput";
			id: string;
			name: string;
			description?: string;
			value: string;
			maxFileSize: number;
			editable?: boolean;
	  }
	| {
			type: "previewImage";
			id: string;
			title?: string;
			preset?: "default" | "topbar" | "banner" | "card" | "avatar";
			settingIds?: {
				url?: string;
				size?: string;
				positionX?: string;
				positionY?: string;
				cropTop?: string;
				cropBottom?: string;
				cropLeft?: string;
				cropRight?: string;
				flip?: string;
			};
			editable?: boolean;
	  }
	| {
			type: "custom";
			id: string;
			name?: string;
			description?: string;
			value?: SettingValue;
			constantCss?: string | SettingCssCallback;
			setupFunction?: string | SettingAction;
			uiFunction?: string | ((this: SettingByType<"custom">, frame: HTMLElement) => void | (() => void));
			transparent?: boolean;
			/** Marks a live preview; the settings window floats it beside the window, or lists it at the top if no side fits. */
			preview?: boolean;
			editable?: boolean;
	  }
	| {
			type: "combineSetting";
			id?: string;
			name?: string;
			description?: string;
			settingIds: string[];
			updateFunction?: string;
			editable?: boolean;
	  }
	| {
			type: "conditionSetting";
			id?: string;
			name?: string;
			description?: string;
			condition: SettingRequirements;
			enableCss?: string;
			disableCss?: string;
			enableFunction?: string | SettingAction;
			disableFunction?: string | SettingAction;
			editable?: boolean;
	  }
	| {
			type: "keyboardShortcuts";
			id?: string;
			name?: string;
			description?: string;
			editable?: boolean;
	  }
	| {
			type: "group";
			id?: string;
			text: string;
			leftSeparator?: boolean;
			editable?: boolean;
	  }
	| {
			type: "selectorInput";
			id: string;
			name: string;
			description?: string;
			value: string;
			updateFunction?: string | SettingValueCallback<string>;
			editable?: boolean;
	  }
) &
	BaseSetting;
export type SettingAction = () => void;
export type SettingByType<T extends SettingKind> = Extract<
	Setting,
	{
		type: T;
	}
>;
export type SettingCssCallback = (value: SettingValue) => string;
export type SettingField<T extends SettingKind> = Extract<keyof SettingByType<T>, string>;
export type SettingKind = Setting["type"];
export type SettingRequirementValue = SettingValue | SettingValue[];
export type SettingRequirements = Record<string, SettingRequirementValue>;
export type SettingValue = JsonValue;
export type SettingValueCallback<T extends SettingValue = SettingValue> = (value: T) => void;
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
export type StyleShiftPack = {
	format: typeof PACK_FORMAT;
	id: string;
	name: string;
	version: string;
	runtime: string;
	matches: string[];
	runAt: (typeof RUN_AT_VALUES)[number];
	allFrames: boolean;
	description?: string;
	keepVariables?: string[];
	code?: string;
	css?: string;
	data?: PackData;
	assets?: Record<string, string>;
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
interface KeyHint {
	command: ShortcutCommand;
	label: string;
}
interface TutorialChoice {
	/** Label of the button that continues into the branched content. */
	acceptLabel: string;
	/** Label of the button that skips the branched content. */
	declineLabel: string;
	/**
	 * Step id to jump to when the user declines. When omitted, declining ends
	 * the tutorial with a celebration instead.
	 */
	declineToId?: string;
}
interface TutorialStep {
	id: string;
	tier: TutorialTier;
	title: string;
	accent: string;
	body: string;
	bullets: string[];
	visual?: TutorialVisual;
	shortcut?: KeyHint;
	panelCategory?: string;
	actionLabel?: string;
	targetSelector?: string;
	spotlight?: boolean;
	requiresDeveloperMode?: boolean;
	choice?: TutorialChoice;
	show?: {
		panelCategory?: string;
		themeTab?: "installed" | "store";
		docs?: boolean;
	};
	secondaryShow?: {
		label: string;
		themeTab?: "installed" | "store";
	};
	try?: "quickCustomize" | "customize" | "themeManager";
}
type CreatorProfile = {
	id: string;
	displayName: string;
	avatarUrl: string;
	profileUrl: string;
};
type Option$1 = {
	label: string;
	value: string;
	enableCss?: string;
	enableFunction?: string | SettingAction;
	disableFunction?: string | SettingAction;
};
type PersistedCustomSettingValue<T extends SettingKind> = T extends "custom"
	? {
			value?: PersistedSettingValue;
		}
	: object;
type PersistedExecutableSettingField =
	| "clickFunction"
	| "setupFunction"
	| "updateFunction"
	| "enableFunction"
	| "disableFunction"
	| "constantCss"
	| "uiFunction";
type PersistedExecutableSettingFields<T extends SettingKind> = {
	[K in Extract<keyof SettingByType<T>, PersistedExecutableSettingField>]?: string;
};
type PersistedSettingBase<T extends SettingKind> = Omit<SettingByType<T>, PersistedSettingReplacedField<T>>;
type PersistedSettingMember<T extends SettingKind> = PersistedSettingBase<T> &
	PersistedExecutableSettingFields<T> &
	PersistedSettingMetadata &
	PersistedSettingOptions<T> &
	PersistedCustomSettingValue<T>;
type PersistedSettingMetadata = {
	require?: PersistedSettingRequirements;
	quickCustomize?: QuickCustomizeData;
};
type PersistedSettingOptions<T extends SettingKind> =
	SettingByType<T> extends {
		options: Option$1[];
	}
		? {
				options: PersistedOption[];
			}
		: object;
type PersistedSettingReplacedField<T extends SettingKind> =
	PersistedExecutableSettingField | "options" | "require" | "quickCustomize" | (T extends "custom" ? "value" : never);
type SaveSource = "user" | "preset" | "store";
type SettingMove = {
	from: string;
	to: string;
	onlyIfTargetIs: string;
};
type SettingMoves = readonly SettingMove[];
type ShortcutCommand = (typeof SHORTCUT_COMMANDS)[number];
type StoreEvents = {
	install: string;
	save: string;
	checkInstall: string;
	checkExtension: string;
	ready: string;
	installStatus: string;
};
type StoreItem = {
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
type StorePage = {
	items: StoreItem[];
	total: number;
};
type StoreSearch = {
	query: string;
	tag: string;
	offset: number;
	limit: number;
};
type Tag = {
	id: string;
	name: string;
	slug: string;
	groupName: string;
};
type ThemePreview = (
	target: HTMLElement,
	props: {
		settings: Record<string, SettingValue>;
		backgroundImage?: string;
	},
) => () => void;
type TutorialTier = "core" | "optional";
type TutorialVisual =
	| {
			kind: "keys";
			items: KeyHint[];
	  }
	| {
			kind: "flow";
			items: string[];
	  }
	| {
			kind: "layout";
	  };

export { Option$1 as Option };

export {};
