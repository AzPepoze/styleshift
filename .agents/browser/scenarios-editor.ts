/// <reference types="bun" />
import {
	STORED_SETTINGS_SCRIPT,
	type Scenario,
	type ScenarioContext,
	clickByTextScript,
	expect,
	shownScript,
} from "./scenarios";
import { waitFor } from "./launch";

// ============================
// Config
// ============================

const SETTINGS_WINDOW = ".styleshift-settings-main";
const CONFIG_WINDOW = ".styleshift-window-container";
const SIDEBAR_ITEM = ".styleshift-sidebar-item-wrapper";
const ADD_CATEGORY_BUTTON = ".styleshift-add-category-button";
const ADD_SETTING_BUTTON = ".styleshift-add-setting-button-wrapper .styleshift-button";
const CATALOG_CARD = ".catalog-card";
const CATALOG_NAME = ".catalog-name";
const PROMPT_INPUT = ".prompt-input";
const EDIT_BUTTON = ".styleshift-config-button.edit";
const CAPSULE_TAB = ".capsule-button";
const LOGIC_TAB = "Logic & Code";
const NAV_ITEM = ".logic-nav-item";
const ENABLE_NAV = "On Enable";
const CSS_EDITOR = ".logic-workspace-area .cm-content";
const CSS_EDITOR_LINES = ".logic-workspace-area .cm-line";
const DEVELOPER_MODE_SETTING = "Developer Mode";
const CATEGORY_NAME = "Editor check";
const CHECKBOX_KIND = "checkbox";
const CHECKBOX_NAME = "Some checkbox";
const EDITOR_CSS = "body { outline: 3px solid rgb(1, 2, 3); }";
const OUTLINE_COLOR = "rgb(1, 2, 3)";
const READY_LOG = "bootstrap complete";
const OUTLINE_SET = `getComputedStyle(document.body).outlineColor === "rgb(1, 2, 3)" && getComputedStyle(document.body).outlineWidth === "3px"`;
const STORAGE_TIMEOUT_MS = 15000;

// ============================
// Types
// ============================

/** The extension storage: root keys (addOnItems, developerMode). */
interface StoredData {
	addOnItems?: { category: unknown; settings: { id?: string; name?: string; enableCss?: string }[] }[];
	developerMode?: boolean;
}

// ============================
// Helpers
// ============================

async function readStorage(ctx: ScenarioContext): Promise<StoredData> {
	const all = JSON.parse(await ctx.d.extensionEvaluate<string>(STORED_SETTINGS_SCRIPT)) as Record<string, unknown>;
	const domainData = Object.values(all).find((entry) => entry && typeof entry === "object" && "addOnItems" in entry);
	return (domainData ?? {}) as StoredData;
}

/** The enable CSS of the checkbox added to the test category, as saved in storage. */
function savedEnableCss(stored: StoredData): string | undefined {
	const category = (stored.addOnItems ?? []).find((item) => JSON.stringify(item.category).includes(CATEGORY_NAME));
	return category?.settings.find((setting) => setting.name === CHECKBOX_NAME)?.enableCss;
}

/** JS: the innermost setting frame in the settings window whose text contains `settingName`. */
function settingFrameScript(settingName: string): string {
	return `[...(document.querySelector(${JSON.stringify(SETTINGS_WINDOW)}) ?? document).querySelectorAll(".styleshift-setting-frame")].filter((frame) => frame.textContent.includes(${JSON.stringify(settingName)})).sort((a, b) => a.textContent.length - b.textContent.length)[0]`;
}

/** JS: the close button of the config window (the window that holds the logic tabs). */
function configCloseScript(): string {
	return `[...document.querySelectorAll(".control-btn.close")].find((button) => button.closest(${JSON.stringify(CONFIG_WINDOW)})?.querySelector(${JSON.stringify(NAV_ITEM)}))`;
}

/** JS: the text of every CodeMirror line in the enable CSS editor, joined with newlines. */
function editorTextScript(): string {
	return `[...document.querySelectorAll(${JSON.stringify(CSS_EDITOR_LINES)})].map((line) => line.textContent).join("\\n")`;
}

/** JS: true when the text parses as CSS with one body rule that sets the outline colour. */
function isValidOutlineCssScript(css: string): string {
	return `(() => {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(${JSON.stringify(css)});
		const rules = [...sheet.cssRules];
		return rules.length === 1 && rules[0].selectorText === "body" && rules[0].style.outlineColor === "rgb(1, 2, 3)";
	})()`;
}

async function openSettingsWindow(ctx: ScenarioContext): Promise<void> {
	await ctx.command("toggle_settings");
	await ctx.until(shownScript(SETTINGS_WINDOW), "the settings window to be shown");
}

async function clickSwitch(ctx: ScenarioContext, settingName: string): Promise<void> {
	await ctx.act(`${settingFrameScript(settingName)}.querySelector(".styleshift-switch-input").click()`);
}

/** Focuses the prompt, types the text as real input and confirms with Enter. */
async function answerPrompt(ctx: ScenarioContext, text: string): Promise<void> {
	await ctx.until(`document.querySelector(${JSON.stringify(PROMPT_INPUT)}) !== null`, "the prompt");
	await ctx.act(`document.querySelector(${JSON.stringify(PROMPT_INPUT)}).focus()`);
	await ctx.d.type(text);
	await ctx.d.key("Enter");
	await ctx.until(`document.querySelector(${JSON.stringify(PROMPT_INPUT)}) === null`, "the prompt to close");
}

async function addCategory(ctx: ScenarioContext): Promise<void> {
	await ctx.until(`document.querySelector(${JSON.stringify(ADD_CATEGORY_BUTTON)}) !== null`, "the add category button");
	await ctx.act(`document.querySelector(${JSON.stringify(ADD_CATEGORY_BUTTON)}).click()`);
	await answerPrompt(ctx, CATEGORY_NAME);
}

async function addCheckboxSetting(ctx: ScenarioContext): Promise<void> {
	await ctx.act(clickByTextScript(SIDEBAR_ITEM, CATEGORY_NAME));
	await ctx.until(`document.querySelector(${JSON.stringify(ADD_SETTING_BUTTON)}) !== null`, "the add setting button");
	await ctx.act(`document.querySelector(${JSON.stringify(ADD_SETTING_BUTTON)}).click()`);
	await ctx.until(`document.querySelector(${JSON.stringify(CATALOG_CARD)}) !== null`, "the setting catalog");
	await ctx.act(
		`[...document.querySelectorAll(${JSON.stringify(CATALOG_CARD)})].find((card) => card.querySelector(${JSON.stringify(CATALOG_NAME)}).textContent.trim() === ${JSON.stringify(CHECKBOX_KIND)}).click()`,
	);
	await ctx.until(`${settingFrameScript(CHECKBOX_NAME)} !== undefined`, "the checkbox setting");
}

/** Opens the setting's config window on the Logic & Code tab, then the On Enable section, then focuses its CSS editor. */
async function openEnableCssEditor(ctx: ScenarioContext): Promise<void> {
	await ctx.act(`${settingFrameScript(CHECKBOX_NAME)}.querySelector(${JSON.stringify(EDIT_BUTTON)}).click()`);
	await ctx.until(`document.querySelector(${JSON.stringify(CAPSULE_TAB)}) !== null`, "the setting config tabs");
	await ctx.act(clickByTextScript(CAPSULE_TAB, LOGIC_TAB));
	await ctx.until(`document.querySelector(${JSON.stringify(NAV_ITEM)}) !== null`, "the logic sections");
	await ctx.act(clickByTextScript(NAV_ITEM, ENABLE_NAV));
	await ctx.until(`document.querySelector(${JSON.stringify(CSS_EDITOR)}) !== null`, "the enable CSS editor");
	await ctx.shot("editor-before-focus", ".logic-workspace-area");
	await ctx.act(`document.querySelector(${JSON.stringify(CSS_EDITOR)}).focus()`);
	await ctx.until(
		`document.activeElement === document.querySelector(${JSON.stringify(CSS_EDITOR)})`,
		"the CSS editor to have focus",
	);
}

/** Waits until the editor's lines contain the colour, then returns the text. */
async function readEditorText(ctx: ScenarioContext): Promise<string> {
	await ctx.until(`(${editorTextScript()}).includes(${JSON.stringify(OUTLINE_COLOR)})`, "the typed CSS in the editor");
	return ctx.evaluate<string>(editorTextScript());
}

async function waitForSavedEnableCss(ctx: ScenarioContext): Promise<void> {
	await waitFor(
		async () => {
			const css = savedEnableCss(await readStorage(ctx));
			return css !== undefined && css.includes(OUTLINE_COLOR) ? true : null;
		},
		"the enable CSS to be saved in storage",
		STORAGE_TIMEOUT_MS,
	);
}

/** Closes the config window with its close button and waits until its logic tabs are gone. */
async function closeConfigWindow(ctx: ScenarioContext): Promise<void> {
	await ctx.act(`${configCloseScript()}.click()`);
	await ctx.until(`document.querySelector(${JSON.stringify(NAV_ITEM)}) === null`, "the config window to close");
}

async function reloadPage(ctx: ScenarioContext): Promise<void> {
	const boots = () => ctx.d.consoleLines().filter((line) => line.text.includes(READY_LOG)).length;
	const bootsBeforeReload = boots();
	await ctx.d.reload();
	await waitFor(async () => boots() > bootsBeforeReload, "the extension to finish booting after reload");
}

// ============================
// Scenarios
// ============================

const editor: Scenario = {
	name: "editor",
	description:
		"developer mode adds a category and a checkbox; its enable CSS editor applies to the page and survives a reload",
	async run(ctx) {
		await openSettingsWindow(ctx);
		await clickSwitch(ctx, DEVELOPER_MODE_SETTING);
		await addCategory(ctx);
		await addCheckboxSetting(ctx);
		await openEnableCssEditor(ctx);
		await ctx.d.type(EDITOR_CSS);
		const finalText = await readEditorText(ctx);
		await ctx.shot("editor-css", CSS_EDITOR);
		expect(
			await ctx.evaluate<boolean>(isValidOutlineCssScript(finalText)),
			`the editor text is valid CSS: ${JSON.stringify(finalText)}`,
		);
		await waitForSavedEnableCss(ctx);
		await closeConfigWindow(ctx);
		await clickSwitch(ctx, CHECKBOX_NAME);
		await ctx.until(OUTLINE_SET, "the body outline from the enable CSS");
		await reloadPage(ctx);
		await ctx.until(OUTLINE_SET, "the body outline after reload");
		await openSettingsWindow(ctx);
		await ctx.act(clickByTextScript(SIDEBAR_ITEM, CATEGORY_NAME));
		await ctx.until(`${settingFrameScript(CHECKBOX_NAME)} !== undefined`, "the checkbox setting after reload");
		await ctx.shot("category-after-reload", SETTINGS_WINDOW);
		const stored = await readStorage(ctx);
		expect(stored.developerMode === true, "developer mode is still on after reload");
		expect(
			savedEnableCss(stored) !== undefined &&
				(await ctx.evaluate<boolean>(isValidOutlineCssScript(savedEnableCss(stored)!))),
			"the saved enable CSS is valid CSS",
		);
	},
};

export const EDITOR_SCENARIOS: Scenario[] = [editor];
