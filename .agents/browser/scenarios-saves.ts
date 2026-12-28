/// <reference types="bun" />
import { mkdirSync, writeFileSync } from "fs";
import path from "path";
import { type Scenario, type ScenarioContext, clickByTextScript, expect, shownScript } from "./scenarios";

// ============================
// Config
// ============================

const SETTINGS_WINDOW = ".styleshift-settings-main";
const THEME_MANAGER = ".styleshift-theme-manager";
const CARD = ".theme-card-wrapper";
const BUTTON = ".styleshift-button";
const MODAL = ".styleshift-modal-overlay";
const PREVIEW_BAR = ".styleshift-live-preview-bar-mount";
const LIVE_PREVIEW_PILL = ".live-preview-pill";
const DEMO_CSS = "Enable demo CSS";
const DEMO_COLOR = "Demo color";
const DEMO_MODE = "Demo mode";
const CLEAN_PRESET = "Clean";
const SIDEBAR_ITEM = ".styleshift-sidebar-item-wrapper";
const TEST_PROJECT_ID = "styleshift-test";
const IMPORT_DIR = path.resolve(import.meta.dir, "../../out/browser/imports");
const SAVE_FORMAT = "styleshift.save";
const SAVE_VERSION = 1;
const HTML_PAYLOAD = `<img src="data:," onerror="document.title='ran'">`;
const STORAGE_POLL_MS = 100;
const STORAGE_POLL_COUNT = 100;
const BODY_OUTLINE_SOLID = `getComputedStyle(document.body).outlineStyle === "solid"`;
const DEMO_COLOR_IS = (hex: string) =>
	`/${hex}|${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}/i.test(getComputedStyle(document.documentElement).getPropertyValue("--styleshift-DemoColor"))`;

// ============================
// Helpers
// ============================

/** JS: pixels from the icon's right edge to the label's left edge of the footer button "Save current look". */
const SAVE_BUTTON_GAP_SCRIPT = `(() => { const footer = [...document.querySelectorAll(".size-footer")].find((node) => node.textContent.includes("Save current look")); const icon = footer.querySelector(".styleshift-button-icon"); const label = footer.querySelector(".styleshift-main-description"); return Math.round(label.getBoundingClientRect().left - icon.getBoundingClientRect().right); })()`;

/** JS: the innermost setting frame whose text contains `name`. */
function frameScript(name: string): string {
	return `[...document.querySelectorAll(".styleshift-setting-frame")].filter((frame) => frame.textContent.includes(${JSON.stringify(name)})).sort((a, b) => a.textContent.length - b.textContent.length)[0]`;
}

/** JS: the theme card whose name (without the "(changed)" mark) is `name`, or undefined. */
function cardScript(name: string): string {
	return `[...document.querySelectorAll(${JSON.stringify(CARD)})].find((wrapper) => (wrapper.querySelector(".theme-name")?.textContent ?? "").replace(/\\s*\\(changed\\)$/, "").trim() === ${JSON.stringify(name)})`;
}

function cardActiveScript(name: string): string {
	return `(${cardScript(name)})?.querySelector(".theme-card.active") != null`;
}

function cardExistsScript(name: string): string {
	return `${cardScript(name)} !== undefined`;
}

function modalTextScript(text: string): string {
	return `document.querySelector(${JSON.stringify(MODAL)})?.textContent.includes(${JSON.stringify(text)}) === true`;
}

async function openSettings(ctx: ScenarioContext): Promise<void> {
	await ctx.command("toggle_settings");
	await ctx.until(shownScript(SETTINGS_WINDOW), "the settings window");
}

async function setCheckbox(ctx: ScenarioContext, name: string): Promise<void> {
	await ctx.act(`${frameScript(name)}.querySelector(".styleshift-switch-input").click()`);
}

async function setColor(ctx: ScenarioContext, name: string, hex: string): Promise<void> {
	await ctx.act(
		`(() => { const input = ${frameScript(name)}.querySelector(".styleshift-color-input"); input.value = ${JSON.stringify(hex)}; input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`,
	);
}

async function pickDropdown(ctx: ScenarioContext, settingName: string, itemText: string): Promise<void> {
	await ctx.act(`${frameScript(settingName)}.querySelector(".styleshift-dropdown-trigger").click()`);
	await ctx.until(`document.querySelector(".styleshift-dropdown-menu") !== null`, "the dropdown menu");
	await ctx.act(clickByTextScript(".styleshift-dropdown-item", itemText));
}

async function openThemeManager(ctx: ScenarioContext): Promise<void> {
	await ctx.act(`${frameScript("Themes")}.querySelector(${JSON.stringify(BUTTON)}).click()`);
	await ctx.until(shownScript(THEME_MANAGER), "the theme manager");
	await ctx.until(cardExistsScript(CLEAN_PRESET), "the Clean preset card");
}

/** Clicks an action of the card named `name` (its drawer buttons are clickable without hover). */
async function cardAction(ctx: ScenarioContext, name: string, className: string): Promise<void> {
	await ctx.act(`(${cardScript(name)}).querySelector(${JSON.stringify(`.${className}`)}).click()`);
}

/** JS: the newest dialog on the page (an older one may still be fading out). */
const LAST_MODAL = `[...document.querySelectorAll(${JSON.stringify(MODAL)})].at(-1)`;

/** Types into the newest prompt and presses its OK button. */
async function answerPrompt(ctx: ScenarioContext, value: string): Promise<void> {
	await ctx.until(`${LAST_MODAL}?.querySelector(".prompt-input") != null`, "the prompt");
	await ctx.act(
		`(() => { const input = ${LAST_MODAL}.querySelector(".prompt-input"); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
	);
	await clickInLastModal(ctx, "OK");
}

/** Clicks the button of the newest dialog whose text contains `label`. */
async function clickInLastModal(ctx: ScenarioContext, label: string): Promise<void> {
	await ctx.act(
		`(() => { const el = [...${LAST_MODAL}.querySelectorAll(${JSON.stringify(BUTTON)})].find((node) => node.textContent.trim().includes(${JSON.stringify(label)})); if (!el) throw new Error("No dialog button ${label}"); el.click(); return true; })()`,
	);
}

async function clickModalButton(ctx: ScenarioContext, label: string): Promise<void> {
	await ctx.until(`${LAST_MODAL} != null`, "a dialog");
	await clickInLastModal(ctx, label);
}

async function saveCurrentLook(ctx: ScenarioContext, name: string): Promise<void> {
	await ctx.act(clickByTextScript(BUTTON, "Save current look"));
	await answerPrompt(ctx, name);
}

/** The storage root object of the extension, as JSON text. */
async function storageSnapshot(ctx: ScenarioContext): Promise<string> {
	return ctx.d.extensionEvaluate<string>(
		"chrome.storage.local.get(null).then((all) => JSON.stringify(Object.values(all)[0] ?? {}))",
	);
}

async function savedNames(ctx: ScenarioContext): Promise<string[]> {
	const root = JSON.parse(await storageSnapshot(ctx));
	return (root.saves ?? []).map((save: { name: string }) => save.name);
}

async function activeSaveName(ctx: ScenarioContext): Promise<string | null> {
	const root = JSON.parse(await storageSnapshot(ctx));
	const save = (root.saves ?? []).find((item: { id: string }) => item.id === root.activeSaveId);
	return save?.name ?? null;
}

/** Writes a save file in the export format into the imports folder and returns its absolute path. */
function writeSaveFile(name: string, options: { project?: string; items?: unknown[] } = {}): string {
	mkdirSync(IMPORT_DIR, { recursive: true });
	const file = path.join(IMPORT_DIR, `${name}.styleshift.json`);
	const data = {
		format: SAVE_FORMAT,
		version: SAVE_VERSION,
		project: options.project ?? TEST_PROJECT_ID,
		name,
		settings: {},
		items: options.items,
	};
	writeFileSync(file, JSON.stringify(data));
	return file;
}

/** Clicks the footer button `label`, and answers the file dialog it opens with `file`. */
async function importThroughInput(ctx: ScenarioContext, label: string, file: string): Promise<void> {
	await ctx.d.setFiles(() => ctx.act<void>(clickByTextScript(BUTTON, label)), [file]);
}

/** Polls `read` until its text contains `text`. Fails when it does not after the poll count. */
async function untilTextHas(read: () => Promise<string>, text: string, label: string): Promise<void> {
	for (let poll = 0; poll < STORAGE_POLL_COUNT; poll++) {
		if ((await read()).includes(text)) return;
		await new Promise((resolve) => setTimeout(resolve, STORAGE_POLL_MS));
	}
	throw new Error(`Timed out: ${label}`);
}

/** Polls the stored root until it contains `text`. */
function untilStorageHas(ctx: ScenarioContext, text: string, label: string): Promise<void> {
	return untilTextHas(() => storageSnapshot(ctx), text, label);
}

/** Polls the page text until it contains `text`. Compared here, not in the page, so project ids in it are not rewritten. */
function untilPageHas(ctx: ScenarioContext, text: string, label: string): Promise<void> {
	return untilTextHas(() => ctx.evaluate<string>("document.body.textContent"), text, label);
}

// ============================
// Scenarios
// ============================

const savesBasic: Scenario = {
	name: "saves-basic",
	description:
		"save, save again (unique name), rename, duplicate, delete with confirm; presets have no rename or delete",
	async run(ctx) {
		await openSettings(ctx);
		await setCheckbox(ctx, DEMO_CSS);
		await openThemeManager(ctx);
		const preset = await ctx.evaluate<boolean>(
			`(${cardScript(CLEAN_PRESET)}).querySelector(".rename-btn, .delete-btn") === null`,
		);
		expect(preset, "the preset card has no rename or delete action");
		await ctx.shot("saves-preset", THEME_MANAGER);
		const footerGap = await ctx.evaluate<number>(SAVE_BUTTON_GAP_SCRIPT);
		expect(footerGap === 6, `the footer icon and its label are 6px apart, got ${footerGap}`);

		await saveCurrentLook(ctx, "Ocean");
		await ctx.until(cardActiveScript("Ocean"), "the Ocean card in use");
		expect((await savedNames(ctx)).includes("Ocean"), "Ocean is in storage");
		expect((await activeSaveName(ctx)) === "Ocean", "Ocean is the active save in storage");

		await saveCurrentLook(ctx, "Ocean");
		await ctx.until(cardExistsScript("Ocean 2"), "the Ocean 2 card");

		await cardAction(ctx, "Ocean 2", "rename-btn");
		await answerPrompt(ctx, "Forest");
		await ctx.until(cardExistsScript("Forest"), "the renamed Forest card");

		await cardAction(ctx, "Forest", "duplicate-btn");
		await ctx.until(cardExistsScript("Forest 2"), "the duplicate Forest 2 card");

		await cardAction(ctx, "Forest 2", "delete-btn");
		await clickModalButton(ctx, "Confirm");
		await ctx.until(`!(${cardExistsScript("Forest 2")})`, "Forest 2 removed");
		expect(!(await savedNames(ctx)).includes("Forest 2"), "Forest 2 is gone from storage");
	},
};

const savesLoad: Scenario = {
	name: "saves-load",
	description:
		"changed mark, unsaved-changes choice (Cancel keeps, Discard loads), defaults for missing settings, survives reload",
	async run(ctx) {
		await openSettings(ctx);
		await setCheckbox(ctx, DEMO_CSS);
		await setColor(ctx, DEMO_COLOR, "#00ff00");
		await pickDropdown(ctx, DEMO_MODE, "Second");
		await openThemeManager(ctx);
		await saveCurrentLook(ctx, "Ocean");
		await ctx.until(cardActiveScript("Ocean"), "Ocean in use");
		await ctx.shot("saves-in-use", THEME_MANAGER);

		await setColor(ctx, DEMO_COLOR, "#0000ff");
		await ctx.until(
			`(${cardScript("Ocean")})?.querySelector(".theme-name").textContent.includes("(changed)")`,
			"the (changed) mark on Ocean",
		);
		await ctx.shot("saves-changed", THEME_MANAGER);

		await cardAction(ctx, CLEAN_PRESET, "apply-action-btn");
		await ctx.until(modalTextScript("Unsaved changes"), "the unsaved-changes dialog");
		await ctx.shot("saves-unsaved-dialog", MODAL);
		await clickModalButton(ctx, "Cancel");
		await ctx.until(`!document.querySelector(${JSON.stringify(MODAL)})`, "the dialog closed");
		await ctx.until(DEMO_COLOR_IS("#0000ff"), "Cancel keeps the color");
		expect((await activeSaveName(ctx)) === "Ocean", "Cancel keeps Ocean active");

		await cardAction(ctx, CLEAN_PRESET, "apply-action-btn");
		await ctx.until(modalTextScript("Unsaved changes"), "the unsaved-changes dialog again");
		await clickModalButton(ctx, "Discard");
		await ctx.until(cardActiveScript(CLEAN_PRESET), "Clean in use");

		const check = async () => {
			await ctx.until(`!(${BODY_OUTLINE_SOLID})`, "the Clean preset has no demo outline (defaults)");
			await ctx.until(DEMO_COLOR_IS("#ff00ff"), "the Clean preset color");
			await ctx.until(
				`document.querySelector(".styleshift-dropdown-trigger .current-value")?.textContent.includes("First")`,
				"the missing mode is back at its default",
			);
		};
		await check();
		expect((await activeSaveName(ctx)) === null, "a preset is not a stored save");
		await ctx.d.reload();
		await openSettings(ctx);
		await check();
	},
};

const savesNeverSaved: Scenario = {
	name: "saves-never-saved",
	description: "a fresh profile with no change: loading a preset does not ask",
	async run(ctx) {
		await openSettings(ctx);
		await openThemeManager(ctx);
		await cardAction(ctx, CLEAN_PRESET, "apply-action-btn");
		await ctx.until(cardActiveScript(CLEAN_PRESET), "Clean in use without a question");
		expect(!(await ctx.evaluate<boolean>(`document.querySelector(${JSON.stringify(MODAL)}) !== null`)), "no dialog");
	},
};

const savesNeverSavedChanged: Scenario = {
	name: "saves-never-saved-changed",
	description: "a fresh profile with one change: loading a preset asks first",
	async run(ctx) {
		await openSettings(ctx);
		await setCheckbox(ctx, DEMO_CSS);
		await openThemeManager(ctx);
		await cardAction(ctx, CLEAN_PRESET, "apply-action-btn");
		await ctx.until(modalTextScript("Unsaved changes"), "the unsaved-changes dialog");
		await clickModalButton(ctx, "Cancel");
		await ctx.until(`!document.querySelector(${JSON.stringify(MODAL)})`, "the dialog closed");
		expect(!(await ctx.evaluate<boolean>(cardActiveScript(CLEAN_PRESET))), "Clean is not in use after Cancel");
	},
};

const savesPreview: Scenario = {
	name: "saves-preview",
	description:
		"live preview changes the page, not storage; Cancel restores; Keep loads; reload during preview keeps storage",
	async run(ctx) {
		await openSettings(ctx);
		await setCheckbox(ctx, DEMO_CSS);
		await openThemeManager(ctx);
		await saveCurrentLook(ctx, "Ocean");
		await ctx.until(cardActiveScript("Ocean"), "Ocean in use");
		const before = await storageSnapshot(ctx);

		await cardAction(ctx, CLEAN_PRESET, "live-preview-btn");
		await ctx.until(`document.querySelector(${JSON.stringify(PREVIEW_BAR)}) !== null`, "the preview bar");
		await ctx.shot("saves-live-preview", LIVE_PREVIEW_PILL);
		await ctx.until(`!(${BODY_OUTLINE_SOLID})`, "the preview look on the page");
		expect((await storageSnapshot(ctx)) === before, "storage is byte-identical during the preview");

		await ctx.act(`document.querySelector(".styleshift-live-preview-bar-mount .cancel-btn").click()`);
		await ctx.until(shownScript(THEME_MANAGER), "the theme manager back after Cancel");
		await ctx.until(BODY_OUTLINE_SOLID, "Cancel restores the Ocean look");
		expect((await storageSnapshot(ctx)) === before, "storage is unchanged after Cancel");

		await cardAction(ctx, CLEAN_PRESET, "live-preview-btn");
		await ctx.until(`document.querySelector(${JSON.stringify(PREVIEW_BAR)}) !== null`, "the preview bar again");
		await ctx.act(`document.querySelector(".styleshift-live-preview-bar-mount .apply-btn").click()`);
		await ctx.until(`!(${BODY_OUTLINE_SOLID})`, "the Clean look after Apply");
		await ctx.until(DEMO_COLOR_IS("#ff00ff"), "the Clean color after Apply");
		await untilStorageHas(ctx, "preset:clean", "the preset stored as active after Apply");
		expect((await storageSnapshot(ctx)).includes("preset:clean"), "Apply makes the preset the active save");
		await openThemeManager(ctx);

		const beforeReload = await storageSnapshot(ctx);
		await cardAction(ctx, "Ocean", "live-preview-btn");
		await ctx.until(`document.querySelector(${JSON.stringify(PREVIEW_BAR)}) !== null`, "the preview bar for Ocean");
		await ctx.d.reload();
		await ctx.until(`document.readyState === "complete"`, "the page after reload");
		expect((await storageSnapshot(ctx)) === beforeReload, "a reload during the preview leaves storage unchanged");

		await openSettings(ctx);
		await setColor(ctx, DEMO_COLOR, "#123456");
		await openThemeManager(ctx);
		const beforeUnsavedApply = await storageSnapshot(ctx);
		await cardAction(ctx, "Ocean", "live-preview-btn");
		await ctx.until(
			`document.querySelector(${JSON.stringify(PREVIEW_BAR)}) !== null`,
			"the preview bar for the unsaved look",
		);
		await ctx.act(`document.querySelector(".styleshift-live-preview-bar-mount .apply-btn").click()`);
		await ctx.until(modalTextScript("Unsaved changes"), "the unsaved-changes dialog after Apply");
		const choices = await ctx.evaluate<string>(
			`[...${LAST_MODAL}.querySelectorAll(${JSON.stringify(BUTTON)})].map((node) => node.textContent.trim()).join("|")`,
		);
		expect(
			["Save as new", "Discard", "Cancel"].every((label) => choices.includes(label)),
			`the dialog offers Save as new, Discard and Cancel, got ${choices}`,
		);
		await clickModalButton(ctx, "Cancel");
		await ctx.until(`!document.querySelector(${JSON.stringify(MODAL)})`, "the dialog closed after Cancel");
		await ctx.until(DEMO_COLOR_IS("#123456"), "Cancel keeps the unsaved color");
		expect((await storageSnapshot(ctx)) === beforeUnsavedApply, "storage is unchanged after Cancel in the dialog");
	},
};

const savesFile: Scenario = {
	name: "saves-file",
	description: "export a save, then import files through the file input: a new card; another project's file is refused",
	async run(ctx) {
		await openSettings(ctx);
		await openThemeManager(ctx);
		await saveCurrentLook(ctx, "Ocean");
		await ctx.until(cardActiveScript("Ocean"), "Ocean in use");
		await cardAction(ctx, "Ocean", "export-btn");
		await ctx.until(`document.body.textContent.includes("Ocean.styleshift.json")`, "the export notice");

		await importThroughInput(ctx, "Import save", writeSaveFile("Imported Ocean"));
		await ctx.until(cardExistsScript("Imported Ocean"), "the imported card");

		await importThroughInput(ctx, "Import save", writeSaveFile("Other", { project: "other-project" }));
		const refusal = `This save is for other-project, not for ${TEST_PROJECT_ID}.`;
		await untilPageHas(ctx, refusal, "the refusal message");
	},
};

const savesHtml: Scenario = {
	name: "saves-html",
	description: "an imported save whose custom item has html in a text setting never runs its script",
	async run(ctx) {
		await openSettings(ctx);
		await openThemeManager(ctx);
		const items = [{ category: "Imported notes", settings: [{ type: "text", html: HTML_PAYLOAD }] }];
		await ctx.act(
			`(() => { const probe = document.createElement("div"); probe.id = "payload-probe"; probe.innerHTML = ${JSON.stringify(HTML_PAYLOAD)}; document.body.append(probe); return true; })()`,
		);
		await ctx.until(`document.title === "ran"`, "the payload to run as page html");
		await ctx.act(`(() => { document.getElementById("payload-probe").remove(); document.title = ""; return true; })()`);
		await importThroughInput(ctx, "Import save", writeSaveFile("Notes", { items }));
		await ctx.until(cardExistsScript("Notes"), "the imported Notes card");
		await cardAction(ctx, "Notes", "apply-action-btn");
		await ctx.until(cardActiveScript("Notes"), "Notes in use");
		await ctx.until(
			`[...document.querySelectorAll(${JSON.stringify(SIDEBAR_ITEM)})].some((item) => item.textContent.includes("Imported notes"))`,
			"the Imported notes category",
		);
		await ctx.act(clickByTextScript(SIDEBAR_ITEM, "Imported notes"));
		await ctx.until(`document.querySelector(".styleshift-text") !== null`, "the text setting shown");
		expect((await ctx.evaluate<string>("document.title")) !== "ran", "the html script did not run");
	},
};

export const SAVES_SCENARIOS: Scenario[] = [
	savesBasic,
	savesLoad,
	savesNeverSaved,
	savesNeverSavedChanged,
	savesPreview,
	savesFile,
	savesHtml,
];
