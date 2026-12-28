/// <reference types="bun" />
import {
	STORED_SETTINGS_SCRIPT,
	type Scenario,
	type ScenarioContext,
	clickByTextScript,
	expect,
	hostProbeStylesScript,
	installHostProbesScript,
	probeDifferences,
	settledHostProbeStyles,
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
const WORKSPACE = ".logic-workspace-area";
const WORKSPACE_MOUNT = ".workspace-mount";
const CODE_EDITOR = `${WORKSPACE} .cm-content`;
const CODE_EDITOR_LINES = `${WORKSPACE} .cm-line`;
const ACTION_BUTTONS = `${WORKSPACE} .section-actions .styleshift-button`;
const DEVELOPER_MODE_SETTING = "Developer Mode";
const CATEGORY_NAME = "Editor check";
const CHECKBOX_KIND = "checkbox";
const CHECKBOX_NAME = "Some checkbox";
const CHECKBOX_ID = "Test_checkbox";
const EDITOR_CSS = "body { outline: 3px solid rgb(1, 2, 3); }";
const OUTLINE_COLOR = "rgb(1, 2, 3)";
const EDITOR_JS = 'document.title = "ran"';
const READY_LOG = "bootstrap complete";
const OUTLINE_SET = `getComputedStyle(document.body).outlineColor === "rgb(1, 2, 3)" && getComputedStyle(document.body).outlineWidth === "3px"`;
const UNSUPPORTED_TEXT = "Custom JavaScript needs User Scripts, which is not available here.";
const NOTICE_COUNT = "__styleshiftUserCodeNotices";
const STORAGE_TIMEOUT_MS = 15000;
const AUTOCOMPLETE_TYPED = "body { col";
const AUTOCOMPLETE_POPUP = ".styleshift-main .cm-tooltip-autocomplete";
const PROBE_DIFFERENCES_SHOWN = 10;

// ============================
// Types
// ============================

/** The extension storage: root keys (addOnItems, developerMode). */
interface StoredData {
	addOnItems?: { category: unknown; settings: Record<string, unknown>[] }[];
	developerMode?: boolean;
	currentSettings?: Record<string, unknown>;
}

// ============================
// Helpers
// ============================

async function readStorage(ctx: ScenarioContext): Promise<StoredData> {
	const all = JSON.parse(await ctx.d.extensionEvaluate<string>(STORED_SETTINGS_SCRIPT)) as Record<string, unknown>;
	const domainData = Object.values(all).find((entry) => entry && typeof entry === "object" && "addOnItems" in entry);
	return (domainData ?? {}) as StoredData;
}

/** The value of one key of the checkbox added to the test category, as saved in storage. */
function savedSettingValue(stored: StoredData, key: string): unknown {
	const category = (stored.addOnItems ?? []).find((item) => JSON.stringify(item.category).includes(CATEGORY_NAME));
	return category?.settings.find((setting) => setting.name === CHECKBOX_NAME)?.[key];
}

/** JS: the innermost setting frame in the settings window whose text contains `settingName`. */
function settingFrameScript(settingName: string): string {
	return `[...(document.querySelector(${JSON.stringify(SETTINGS_WINDOW)}) ?? document).querySelectorAll(".styleshift-setting-frame")].filter((frame) => frame.textContent.includes(${JSON.stringify(settingName)})).sort((a, b) => a.textContent.length - b.textContent.length)[0]`;
}

/** JS: the close button of the config window (the window that holds the logic tabs). */
function configCloseScript(): string {
	return `[...document.querySelectorAll(".control-btn.close")].find((button) => button.closest(${JSON.stringify(CONFIG_WINDOW)})?.querySelector(${JSON.stringify(NAV_ITEM)}))`;
}

/** JS: the text of every CodeMirror line in the open editor, joined with newlines. */
function editorTextScript(): string {
	return `[...document.querySelectorAll(${JSON.stringify(CODE_EDITOR_LINES)})].map((line) => line.textContent).join("\\n")`;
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

/** JS: true when the workspace mount of the config editor has no running animation. */
function panelIdleScript(): string {
	return `(document.querySelector(${JSON.stringify(WORKSPACE_MOUNT)})?.getAnimations().length ?? 0) === 0`;
}

/**
 * JS: layout problems of the editor's section actions (API reference, Run): a button whose text is wider than
 * the button, a child past the button's right edge, the workspace's sideways scroll, and any element past its right edge.
 */
function layoutProblemsScript(): string {
	return `(() => {
		const problems = [];
		const area = document.querySelector(${JSON.stringify(WORKSPACE)});
		if (!area) return ["no editor workspace"];
		if (area.scrollWidth > area.clientWidth) problems.push("sideways scroll: scrollWidth " + area.scrollWidth + " > clientWidth " + area.clientWidth);
		const areaRight = area.getBoundingClientRect().right;
		for (const el of area.querySelectorAll("*")) {
			if (el.getBoundingClientRect().right > areaRight + 1) problems.push("past the workspace edge: " + el.tagName + "." + el.getAttribute("class"));
		}
		for (const button of document.querySelectorAll(${JSON.stringify(ACTION_BUTTONS)})) {
			const box = button.getBoundingClientRect();
			if (button.scrollWidth > button.clientWidth) problems.push("button text overflows: " + button.textContent.trim());
			for (const child of button.querySelectorAll("*")) {
				if (child.getBoundingClientRect().right > box.right + 1) problems.push("button child past its edge: " + child.textContent.trim());
			}
		}
		return problems;
	})()`;
}

/** JS: installs a counter of notifications with the User Scripts text, on every node added to the page. */
function installNoticeCounterScript(): string {
	return `(() => {
		const notices = new Set();
		window.${NOTICE_COUNT} = notices;
		const remember = (el) => {
			const frame = el.closest(".styleshift-notification");
			if (frame && frame.textContent.includes(${JSON.stringify(UNSUPPORTED_TEXT)})) notices.add(frame);
		};
		new MutationObserver((records) => {
			for (const record of records) {
				if (record.target.nodeType === 1) remember(record.target);
				else if (record.target.parentElement) remember(record.target.parentElement);
				for (const node of record.addedNodes) {
					if (node.nodeType === 1) remember(node);
				}
			}
		}).observe(document.body, { childList: true, characterData: true, subtree: true });
		return true;
	})()`;
}

/** Waits until storage holds the checkbox's value. */
async function waitForStoredCheckbox(ctx: ScenarioContext, value: boolean): Promise<void> {
	await waitFor(
		async () => ((await readStorage(ctx)).currentSettings?.[CHECKBOX_ID] === value ? true : null),
		`the checkbox value ${value} in storage`,
		STORAGE_TIMEOUT_MS,
	);
}

/** Waits for two animation frames in the page, so a state change made by the last click has been drawn. */
async function twoFrames(ctx: ScenarioContext): Promise<void> {
	await ctx.evaluate<boolean>(
		"new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))",
	);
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

/** Waits until the workspace mount has no running animation, twice in a row, so the editor is not moving. */
async function waitForPanelIdle(ctx: ScenarioContext): Promise<void> {
	await waitFor(
		async () => {
			const first = await ctx.evaluate<boolean>(panelIdleScript());
			const second = first && (await ctx.evaluate<boolean>(panelIdleScript()));
			return second ? true : null;
		},
		"the editor panel to finish its animation",
		STORAGE_TIMEOUT_MS,
	);
}

/** Opens the setting's config window on Logic & Code, then the On Enable section, and selects the language tab. */
async function openEnableSection(ctx: ScenarioContext, languageTab: string): Promise<void> {
	await ctx.act(`${settingFrameScript(CHECKBOX_NAME)}.querySelector(${JSON.stringify(EDIT_BUTTON)}).click()`);
	await ctx.until(`document.querySelector(${JSON.stringify(CAPSULE_TAB)}) !== null`, "the setting config tabs");
	await ctx.act(clickByTextScript(CAPSULE_TAB, LOGIC_TAB));
	await ctx.until(`document.querySelector(${JSON.stringify(NAV_ITEM)}) !== null`, "the logic sections");
	await ctx.act(clickByTextScript(NAV_ITEM, ENABLE_NAV));
	await ctx.until(`document.querySelector(${JSON.stringify(CAPSULE_TAB)}) !== null`, "the language tabs");
	await ctx.act(clickByTextScript(CAPSULE_TAB, languageTab));
	await ctx.until(`document.querySelector(${JSON.stringify(CODE_EDITOR)}) !== null`, "the code editor");
	await waitForPanelIdle(ctx);
}

/** Focuses the code editor and waits until it really has the focus. */
async function focusCodeEditor(ctx: ScenarioContext): Promise<void> {
	await ctx.act(`document.querySelector(${JSON.stringify(CODE_EDITOR)}).focus()`);
	await ctx.until(
		`document.activeElement === document.querySelector(${JSON.stringify(CODE_EDITOR)})`,
		"the code editor to have focus",
	);
}

async function readEditorTextUntil(ctx: ScenarioContext, fragment: string): Promise<string> {
	await ctx.until(`(${editorTextScript()}).includes(${JSON.stringify(fragment)})`, `the typed text ${fragment}`);
	return ctx.evaluate<string>(editorTextScript());
}

async function expectLayoutFits(ctx: ScenarioContext, label: string): Promise<void> {
	const problems = await ctx.evaluate<string[]>(layoutProblemsScript());
	expect(problems.length === 0, `${label}: ${problems.join(" | ")}`);
}

async function waitForSavedValue(ctx: ScenarioContext, key: string, fragment: string): Promise<void> {
	await waitFor(
		async () => {
			const value = savedSettingValue(await readStorage(ctx), key);
			return typeof value === "string" && value.includes(fragment) ? true : null;
		},
		`${key} to be saved in storage`,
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

/** Developer mode on, then a category with a checkbox setting, in the settings window. */
async function setUpCheckbox(ctx: ScenarioContext): Promise<void> {
	await openSettingsWindow(ctx);
	await clickSwitch(ctx, DEVELOPER_MODE_SETTING);
	await addCategory(ctx);
	await addCheckboxSetting(ctx);
}

// ============================
// Scenarios
// ============================

const editor: Scenario = {
	name: "editor",
	description:
		"developer mode adds a category and a checkbox; its enable CSS editor applies to the page and survives a reload",
	async run(ctx) {
		await setUpCheckbox(ctx);
		await openEnableSection(ctx, "CSS");
		await focusCodeEditor(ctx);
		await ctx.d.type(EDITOR_CSS);
		const finalText = await readEditorTextUntil(ctx, OUTLINE_COLOR);
		await expectLayoutFits(ctx, "the CSS editor header");
		expect(
			await ctx.evaluate<boolean>(isValidOutlineCssScript(finalText)),
			`the editor text is valid CSS: ${JSON.stringify(finalText)}`,
		);
		await ctx.shot("editor-css", CODE_EDITOR);
		await waitForSavedValue(ctx, "enableCss", OUTLINE_COLOR);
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
		const savedCss = String(savedSettingValue(stored, "enableCss") ?? "");
		expect(
			await ctx.evaluate<boolean>(isValidOutlineCssScript(savedCss)),
			`the saved enable CSS is valid CSS: ${savedCss}`,
		);
	},
};

const editorJs: Scenario = {
	name: "editor-js",
	description:
		"a JS function typed in the On Enable editor fits its buttons; enabling the checkbox does not run it and warns once",
	async run(ctx) {
		await ctx.act(installNoticeCounterScript());
		await setUpCheckbox(ctx);
		await openEnableSection(ctx, "JS");
		await focusCodeEditor(ctx);
		await ctx.d.type(EDITOR_JS);
		await readEditorTextUntil(ctx, "ran");
		await expectLayoutFits(ctx, "the JS editor header");
		await ctx.shot("editor-js", CODE_EDITOR);
		await waitForSavedValue(ctx, "enableFunction", "ran");
		await closeConfigWindow(ctx);
		const noticeCount = () => ctx.evaluate<number>(`window.${NOTICE_COUNT}.size`);
		expect((await noticeCount()) === 0, "the notice counter is 0 before the checkbox is switched on");
		await clickSwitch(ctx, CHECKBOX_NAME);
		await ctx.until(
			`${settingFrameScript(CHECKBOX_NAME)}.querySelector(".styleshift-switch-input").checked`,
			"the checkbox on",
		);
		await ctx.until(`window.${NOTICE_COUNT}.size === 1`, "the User Scripts notice");
		await ctx.shot("editor-js-notice", "body");
		await clickSwitch(ctx, CHECKBOX_NAME);
		await ctx.until(
			`!${settingFrameScript(CHECKBOX_NAME)}.querySelector(".styleshift-switch-input").checked`,
			"the checkbox off",
		);
		await clickSwitch(ctx, CHECKBOX_NAME);
		await ctx.until(
			`${settingFrameScript(CHECKBOX_NAME)}.querySelector(".styleshift-switch-input").checked`,
			"the checkbox on again",
		);
		await waitForStoredCheckbox(ctx, true);
		await twoFrames(ctx);
		expect((await noticeCount()) === 1, "the User Scripts notice is shown exactly once");
		expect((await ctx.evaluate<string>("document.title")) !== "ran", "document.title never becomes ran");
	},
};

/** Fails with the first probe styles that differ between two snapshots, each with its before and after value. */
function expectSameProbeStyles(before: Record<string, string>, after: Record<string, string>, label: string): void {
	const differences = probeDifferences(before, after);
	expect(
		differences.length === 0,
		`${label}: ${differences.length} probe styles differ, first ${PROBE_DIFFERENCES_SHOWN}: ${differences.slice(0, PROBE_DIFFERENCES_SHOWN).join(" | ")}`,
	);
}

async function readProbeStyles(ctx: ScenarioContext): Promise<Record<string, string>> {
	return ctx.evaluate<Record<string, string>>(hostProbeStylesScript());
}

/** Closes the settings window with its toggle command and waits until it is no longer shown. */
async function closeSettingsWindow(ctx: ScenarioContext): Promise<void> {
	await ctx.command("toggle_settings");
	await ctx.until(`!(${shownScript(SETTINGS_WINDOW)})`, "the settings window to close");
}

const editorHostUntouched: Scenario = {
	name: "editor-host-untouched",
	description:
		"the code editor's autocomplete popup and the settings window keep every host probe style (and ::before/::after) of the test page",
	async run(ctx) {
		await ctx.act(installHostProbesScript());
		const before = await settledHostProbeStyles(ctx);
		expect(Object.keys(before).length > 0, "the host probes are on the page");
		await setUpCheckbox(ctx);
		await openEnableSection(ctx, "CSS");
		await focusCodeEditor(ctx);
		await ctx.d.type(AUTOCOMPLETE_TYPED);
		await ctx.until(shownScript(AUTOCOMPLETE_POPUP), "the autocomplete popup");
		await ctx.shot("editor-host-autocomplete", AUTOCOMPLETE_POPUP);
		expectSameProbeStyles(before, await readProbeStyles(ctx), "with the autocomplete popup open");
		await closeConfigWindow(ctx);
		await closeSettingsWindow(ctx);
		expectSameProbeStyles(before, await readProbeStyles(ctx), "after closing the editor and the settings window");
	},
};

export const EDITOR_SCENARIOS: Scenario[] = [editor, editorJs, editorHostUntouched];
