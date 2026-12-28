/// <reference types="bun" />
import path from "path";
import type { ConsoleLine, Driver } from "./driver";
import { OUT_DIR, type BrowserName, lastErrorNote, waitFor } from "./launch";
import { type BuildEntry, type ExtensionInfo, TEST_PROJECT, appCommandScript } from "./runner";
import { SAVES_SCENARIOS } from "./scenarios-saves";
import { EDITOR_SCENARIOS } from "./scenarios-editor";
import { MULTI_SCENARIOS } from "./scenarios-multi";
import { APP_SCENARIOS } from "./scenarios-app";
import { PACK_SCENARIOS } from "./scenarios-packs";
import { PACK_SECURITY_SCENARIOS } from "./scenarios-packs-security";

// ============================
// Config
// ============================

export const STEP_TIMEOUT_MS = 15000;
const LOGGER_ERROR_TAG = "[ERROR]";
export const ENGINE_TOKEN = "styleshift-";
const TUTORIAL_MAX_STEPS = 30;
export const SETTINGS_WINDOW = ".styleshift-settings-main";
export const WINDOW = ".styleshift-window-container";
export const SIDEBAR_ITEM = ".styleshift-sidebar-item-wrapper";
export const DEMO_CSS_SETTING = "Enable demo CSS";
const DEMO_CSS_ID = "EnableDemoCss";
export const STORED_SETTINGS_SCRIPT = `chrome.storage.local.get(null).then((all) => JSON.stringify(all))`;
export const DEMO_COLOR_SETTING = "Demo color";
const DEMO_MODE_SETTING = "Demo mode";
const PROJECT_SETTINGS = [DEMO_CSS_SETTING, DEMO_COLOR_SETTING, DEMO_MODE_SETTING];

// ============================
// Types
// ============================

export interface ScenarioContext {
	d: Driver;
	browser: BrowserName;
	pageUrl: string;
	origin: string;
	/** Selector prefix of this extension: its project id and a dash. Engine class names are written "styleshift-..." in steps. */
	prefix: string;
	/** The stored settings of this extension, as JSON. */
	storage(): Promise<string>;
	/** The context of another extension in this scenario (by project id). Its steps run with its own prefix and app commands. */
	extension(id: string): ScenarioContext;
	/** Waits until `selector` is shown (visible, in view, opacity 1, its animations done), then writes out/browser/<browser>-<name>.png. */
	shot(name: string, selector: string): Promise<string>;
	/** Sends an app command (toggle_settings, toggle_customize, toggle_dev_mode) from the extension background. */
	command(name: string): Promise<void>;
	/** Runs a page expression and returns its value. Engine class names ("styleshift-...") are written with the project prefix. */
	evaluate<T>(expression: string): Promise<T>;
	/** Waits until the page expression is truthy. */
	until(expression: string, label: string): Promise<void>;
	/** Runs a page expression that clicks or changes something and returns its value. */
	act<T>(expression: string): Promise<T>;
}

export interface Scenario {
	name: string;
	description: string;
	/** The projects to load, in order (the first is the default extension). Defaults to the test project. */
	builds?: BuildEntry[];
	run(ctx: ScenarioContext): Promise<void>;
}

/** The projects a scenario loads when it names none. */
export const DEFAULT_BUILDS: BuildEntry[] = [{ project: TEST_PROJECT }];

export interface ScenarioResult {
	name: string;
	browser: BrowserName;
	ok: boolean;
	ms: number;
	error?: string;
}

// ============================
// Helpers
// ============================

export function expect(condition: unknown, message: string): void {
	if (!condition) throw new Error(`Expectation failed: ${message}`);
}

/** An error when the level is error or exception, or when the text carries the logger's [ERROR] tag. */
export function isErrorLine(line: ConsoleLine): boolean {
	return line.level === "error" || line.level === "exception" || line.text.includes(LOGGER_ERROR_TAG);
}

/** JS: true when the first element matching `selector` is drawn on screen. */
export function visibleScript(selector: string): string {
	return `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`;
}

/**
 * JS: true when the first element matching `selector` is shown: drawn, inside the viewport, fully opaque
 * (with its ancestors), and every finite animation in its subtree has finished. Infinite animations are ignored.
 */
export function shownScript(selector: string): string {
	return shownElementScript(`document.querySelector(${JSON.stringify(selector)})`);
}

/** Same check for an element given as a JS expression. */
export function shownElementScript(elementExpression: string): string {
	return `(() => {
		const el = ${elementExpression};
		if (!el) return false;
		const r = el.getBoundingClientRect();
		if (!(r.width > 0 && r.height > 0)) return false;
		if (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return false;
		let opacity = 1;
		for (let node = el; node; node = node.parentElement) opacity *= parseFloat(getComputedStyle(node).opacity);
		if (opacity < 0.99) return false;
		return el.getAnimations({ subtree: true }).every((animation) => animation.effect?.getComputedTiming().iterations === Infinity || animation.playState === "finished");
	})()`;
}

/** JS: clicks the first element matching `selector` whose text contains `text`. Throws when none matches. */
export function clickByTextScript(selector: string, text: string): string {
	return `(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((node) => node.textContent.trim().includes(${JSON.stringify(text)})); if (!el) throw new Error("No ${selector} with text ${text}"); el.click(); return true; })()`;
}

/** JS: the innermost setting frame whose text contains `name` (outer frames contain the whole window). */
export function settingFrameScript(name: string): string {
	return `[...document.querySelectorAll(".styleshift-setting-frame")].filter((frame) => frame.textContent.includes(${JSON.stringify(name)})).sort((a, b) => a.textContent.length - b.textContent.length)[0]`;
}

export const BUTTON = ".styleshift-button";
/** JS: true when a visible leaf element of the settings window reads "Version ...". */
const VERSION_LINE_SCRIPT = `[...document.querySelectorAll(${JSON.stringify(`${WINDOW} *`)})].some((el) => el.children.length === 0 && el.textContent.trim().startsWith("Version ") && el.getBoundingClientRect().height > 0)`;
const HIGHLIGHT_LAYER = ".styleshift-highlight-layer";

function sidebarLabelsScript(): string {
	return `[...document.querySelectorAll(${JSON.stringify(SIDEBAR_ITEM)})].map((item) => item.textContent.trim())`;
}

// ============================
// Steps used by many scenarios
// ============================

export async function openSettings(ctx: ScenarioContext): Promise<void> {
	await ctx.command("toggle_settings");
	await ctx.until(visibleScript(SETTINGS_WINDOW), "the settings window");
}

export async function clickSettingCheckbox(ctx: ScenarioContext, name: string): Promise<void> {
	await ctx.act(`${settingFrameScript(name)}.querySelector(".styleshift-switch-input").click()`);
}

export async function setSettingColor(ctx: ScenarioContext, name: string, hex: string): Promise<void> {
	await ctx.act(
		`(() => { const input = ${settingFrameScript(name)}.querySelector(".styleshift-color-input"); input.value = ${JSON.stringify(hex)}; input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`,
	);
}

async function pickDropdownItem(ctx: ScenarioContext, settingName: string, itemText: string): Promise<void> {
	await ctx.act(`${settingFrameScript(settingName)}.querySelector(".styleshift-dropdown-trigger").click()`);
	await ctx.until(`document.querySelector(".styleshift-dropdown-menu") !== null`, "the dropdown menu");
	await ctx.act(clickByTextScript(".styleshift-dropdown-item", itemText));
}

export const BODY_OUTLINE_SOLID = `getComputedStyle(document.body).outlineStyle === "solid"`;

// ============================
// Scenarios
// ============================

const settingsOpen: Scenario = {
	name: "settings-open",
	description: "toggle_settings opens the settings window and the sidebar lists the categories",
	async run(ctx) {
		await openSettings(ctx);
		const labels = await ctx.evaluate<string[]>(sidebarLabelsScript());
		expect(labels.length > 0, "the sidebar lists at least one category");
		expect(
			labels.some((label) => label.includes("Look")),
			`the sidebar lists "Look", got ${labels.join(", ")}`,
		);
		await ctx.until(VERSION_LINE_SCRIPT, "the version line in the title card");
		await ctx.act(clickByTextScript(SIDEBAR_ITEM, "Look"));
		for (const name of PROJECT_SETTINGS) {
			await ctx.until(shownElementScript(settingFrameScript(name)), `the project setting "${name}" to be shown`);
		}
		await clickSettingCheckbox(ctx, DEMO_CSS_SETTING);
		await ctx.until(
			`${settingFrameScript(DEMO_CSS_SETTING)}.querySelector(".styleshift-switch-input").checked`,
			"the demo checkbox to turn on by a click",
		);
		await clickSettingCheckbox(ctx, DEMO_CSS_SETTING);
		await ctx.until(
			`!${settingFrameScript(DEMO_CSS_SETTING)}.querySelector(".styleshift-switch-input").checked`,
			"the demo checkbox to turn off by a click",
		);
		await ctx.shot("settings-window", WINDOW);
	},
};

const settingApplies: Scenario = {
	name: "setting-applies",
	description:
		"checkbox (enableCss), color (its default variable) and dropdown change the page; the value survives a reload",
	async run(ctx) {
		await openSettings(ctx);
		await clickSettingCheckbox(ctx, DEMO_CSS_SETTING);
		await ctx.until(BODY_OUTLINE_SOLID, "the body outline from enableCss");
		await setSettingColor(ctx, DEMO_COLOR_SETTING, "#00ff00");
		await ctx.until(
			`/00ff00|0, 255, 0/i.test(getComputedStyle(document.documentElement).getPropertyValue("--styleshift-DemoColor"))`,
			"the --styleshift-DemoColor variable",
		);
		await pickDropdownItem(ctx, DEMO_MODE_SETTING, "Second");
		await ctx.until(
			`document.querySelector(".styleshift-dropdown-trigger .current-value")?.textContent.includes("Second")`,
			"the dropdown value",
		);
		await ctx.d.reload();
		await ctx.until(BODY_OUTLINE_SOLID, "the body outline after reload");
		await ctx.until(
			`/00ff00|0, 255, 0/i.test(getComputedStyle(document.documentElement).getPropertyValue("--styleshift-DemoColor"))`,
			"the color after reload",
		);
	},
};

const settingsNav: Scenario = {
	name: "settings-nav",
	description: "clicking every sidebar entry keeps the settings window open",
	async run(ctx) {
		await openSettings(ctx);
		const count = await ctx.evaluate<number>(`document.querySelectorAll(${JSON.stringify(SIDEBAR_ITEM)}).length`);
		expect(count > 0, "the sidebar has entries");
		for (let index = 0; index < count; index++) {
			await ctx.act(`document.querySelectorAll(${JSON.stringify(SIDEBAR_ITEM)})[${index}].click()`);
			await ctx.until(visibleScript(SETTINGS_WINDOW), `the settings window after entry ${index}`);
		}
	},
};

const themes: Scenario = {
	name: "themes",
	description: "Settings > Themes opens the theme manager",
	async run(ctx) {
		await openSettings(ctx);
		await ctx.act(`${settingFrameScript("Themes")}.querySelector(${JSON.stringify(BUTTON)}).click()`);
		await ctx.until(visibleScript(".styleshift-theme-manager"), "the theme manager");
		await ctx.shot("theme-manager", ".styleshift-theme-manager");
	},
};

const customize: Scenario = {
	name: "customize",
	description: "toggle_customize opens picking mode and Escape leaves it",
	async run(ctx) {
		await ctx.command("toggle_customize");
		await ctx.until(visibleScript(HIGHLIGHT_LAYER), "the picking mode layer");
		await ctx.shot("customize-picking", HIGHLIGHT_LAYER);
		await ctx.d.key("Escape");
		await ctx.until(
			`document.querySelector(${JSON.stringify(HIGHLIGHT_LAYER)}) === null`,
			"the picking mode layer to close",
		);
	},
};

const tutorial: Scenario = {
	name: "tutorial",
	description: "the tutorial opens, Next runs to the end, and it closes",
	async run(ctx) {
		await openSettings(ctx);
		await ctx.act(`${settingFrameScript("Tutorial")}.querySelector(${JSON.stringify(BUTTON)}).click()`);
		await ctx.until(
			`[...document.querySelectorAll(${JSON.stringify(BUTTON)})].some((b) => b.textContent.includes("Start Tutorial"))`,
			"the tutorial confirmation",
		);
		await ctx.act(clickByTextScript(BUTTON, "Start Tutorial"));
		await ctx.until(visibleScript(".tutorial-tour-container"), "the tutorial");
		await ctx.shot("tutorial", ".tutorial-card");
		for (let step = 0; step < TUTORIAL_MAX_STEPS; step++) {
			const hasNext = await ctx.evaluate<boolean>(
				`[...document.querySelectorAll(${JSON.stringify(BUTTON)})].some((b) => b.textContent.trim() === "Next")`,
			);
			if (!hasNext) break;
			await ctx.act(clickByTextScript(BUTTON, "Next"));
		}
		await ctx.act(`document.querySelector(".card-close").click()`);
		await ctx.until(`document.querySelector(".tutorial-tour-container") === null`, "the tutorial to close");
	},
};

const optionsPage: Scenario = {
	name: "options-page",
	description:
		"the extension's settings page opens, a value changed there is saved, and a reloaded normal page shows it",
	async run(ctx) {
		await openSettings(ctx);
		await ctx.act(clickByTextScript(BUTTON, "Full Settings Page"));
		await ctx.d.switchToTab("setting/styleshift.html");
		await ctx.until(visibleScript(SETTINGS_WINDOW), "the settings window on the options page");
		await ctx.shot("options-page", WINDOW);
		await clickSettingCheckbox(ctx, DEMO_CSS_SETTING);
		await ctx.until(
			`${settingFrameScript(DEMO_CSS_SETTING)}.querySelector(".styleshift-switch-input").checked`,
			"the demo checkbox to be on after the click",
		);
		await ctx.d.switchToTab(ctx.pageUrl);
		await waitFor(
			async () =>
				(await ctx.d.extensionEvaluate<string>(STORED_SETTINGS_SCRIPT)).includes(`"${DEMO_CSS_ID}":true`) || null,
			"the demo setting to be saved in extension storage",
		);
		await ctx.d.reload();
		await ctx.until(BODY_OUTLINE_SOLID, "the body outline on the reloaded normal page");
	},
};

/** Text and box values a host page can change through inheritance or element rules. */
export const ISOLATION_PROPERTIES = [
	"font-family",
	"font-size",
	"font-weight",
	"font-style",
	"line-height",
	"letter-spacing",
	"word-spacing",
	"text-transform",
	"text-align",
	"color",
	"direction",
	"white-space",
	"border-radius",
];
/** Host rules that try to change the UI's text, buttons and inputs. */
export const HOST_LEAK_CSS = `html, body { font-family: Impact, fantasy !important; font-size: 27px; line-height: 3; letter-spacing: 4px; word-spacing: 9px; text-transform: uppercase; text-align: right; color: rgb(0, 128, 0); direction: rtl; font-weight: 900; font-style: italic; white-space: pre; }
* { box-sizing: content-box; }
button, input { font: 20px serif; border-radius: 0; }`;

/** JS: computed values of the listed properties on the first engine window and its first button and input. */
function computedValuesScript(selector: string): string {
	return `(() => {
		const pick = (el) => { const style = getComputedStyle(el); return Object.fromEntries(${JSON.stringify(ISOLATION_PROPERTIES)}.map((name) => [name, style.getPropertyValue(name)])); };
		const window = document.querySelector(${JSON.stringify(selector)});
		if (!window) return null;
		return { window: pick(window), button: pick(window.querySelector("button, .styleshift-button") ?? window), input: pick(window.querySelector("input") ?? window) };
	})()`;
}

const uiIsolated: Scenario = {
	name: "ui-isolated",
	description:
		"the settings window keeps its text values when the page sets unusual inherited values and element rules",
	async run(ctx) {
		await openSettings(ctx);
		await ctx.until(shownScript(WINDOW), "the window to be shown");
		const clean = await ctx.evaluate<unknown>(computedValuesScript(WINDOW));
		await ctx.d.reload();
		await ctx.act(
			`(() => { const style = document.createElement("style"); style.textContent = ${JSON.stringify(HOST_LEAK_CSS)}; document.head.append(style); return true; })()`,
		);
		await openSettings(ctx);
		await ctx.until(shownScript(WINDOW), "the window to be shown with the host rules");
		const leaky = await ctx.evaluate<unknown>(computedValuesScript(WINDOW));
		expect(
			JSON.stringify(clean) === JSON.stringify(leaky),
			`values differ: clean ${JSON.stringify(clean)} leaky ${JSON.stringify(leaky)}`,
		);
	},
};

/**
 * Host markup in the page's own classes, one entry per selector that fa37575 scoped under the engine class.
 * A class prefixed "styleshift-" takes the project id like every engine class name.
 */
const HOST_PROBE_MARKUP = [
	`<div class="cm-editor"><div class="cm-content">Editor text</div></div>`,
	`<span class="material-icons">home</span>`,
	`<span class="arrow-icon">&#9660;</span>`,
	`<div class="fullscreen">Fullscreen box</div>`,
	`<div class="mini"><button class="control-btn">Control</button></div>`,
	`<div class="below-tooltip">Tooltip text</div>`,
	`<div class="quick-group-list">Group list</div>`,
	`<div class="highlight-flash">Flash</div>`,
	`<div class="selection-overlay tooltip-bottom"><div class="selector-tooltip">Tip</div></div>`,
	`<div class="cm-tooltip-header"><span class="cm-tooltip-title">Title</span><span class="cm-tooltip-badge">Badge</span><div class="cm-tooltip-info">Info</div></div>`,
	`<div class="cm-metadata-doc"><div class="cm-metadata-summary">Summary</div><div class="cm-metadata-tags"><div class="cm-metadata-tag-row"><span class="cm-metadata-tag">tag</span><div class="cm-metadata-tag-body">body</div></div><div class="cm-metadata-example-row"><code class="cm-metadata-example">example</code></div></div><span class="cm-metadata-type-badge">type</span></div>`,
	`<div class="cm-tooltip cm-tooltip-autocomplete"><ul><li aria-selected="true"><span class="cm-completionLabel">Label</span><span class="cm-completionDetail">Detail</span><span class="cm-completionIcon"></span></li><li>Last</li></ul></div>`,
	`<div class="cm-completionInfo">Completion info</div>`,
	`<div class="cm-panels"><div class="cm-panels-top"><div class="cm-panel cm-search"><label>Find</label><input type="text" class="cm-textfield" placeholder="Find"><input type="checkbox"><button>Next</button><button name="close">x</button></div></div></div>`,
	`<mark class="cm-searchMatch">match</mark><mark class="cm-searchMatch cm-searchMatch-selected">selected</mark>`,
	`<div class="styleshift-setting-frame styleshift-setting-requirement-warning"><div class="styleshift-setting-row-content">Row</div></div>`,
];
const HOST_PROBE_ID = "host-probes";

/** JS: puts the host probe markup at the end of the page, replacing an earlier copy. */
export function installHostProbesScript(): string {
	return `(() => {
		document.getElementById(${JSON.stringify(HOST_PROBE_ID)})?.remove();
		const box = document.createElement("section");
		box.id = ${JSON.stringify(HOST_PROBE_ID)};
		box.innerHTML = ${JSON.stringify(HOST_PROBE_MARKUP.join(""))};
		document.body.append(box);
		return true;
	})()`;
}

/**
 * JS: every computed property of every probe element, and of its ::before and ::after, keyed by
 * "<index> <tag>.<class> <pseudo> <property>". Nothing is picked by hand.
 */
export function hostProbeStylesScript(): string {
	return `(() => {
		const out = {};
		const elements = [...document.querySelectorAll(${JSON.stringify(`#${HOST_PROBE_ID} *`)})];
		elements.forEach((el, index) => {
			for (const pseudo of ["", "::before", "::after"]) {
				const style = getComputedStyle(el, pseudo || null);
				for (const name of style) out[index + " " + el.tagName + "." + el.className + " " + pseudo + " " + name] = style.getPropertyValue(name);
			}
		});
		return out;
	})()`;
}

/** The properties whose computed value differs between two probe snapshots, as "key: before -> after". */
export function probeDifferences(before: Record<string, string>, after: Record<string, string>): string[] {
	const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
	return [...keys].filter((key) => before[key] !== after[key]).map((key) => `${key}: ${before[key]} -> ${after[key]}`);
}

/**
 * Waits for the fonts, then reads the values of `script` until two reads in a row are equal.
 * Fonts that load late change glyph widths.
 */
export async function settledValues(
	evaluate: <T>(expression: string) => Promise<T>,
	script: string,
): Promise<Record<string, string>> {
	await evaluate(`document.fonts.ready.then(() => true)`);
	let previous = await evaluate<Record<string, string>>(script);
	const deadline = Date.now() + STEP_TIMEOUT_MS;
	for (;;) {
		const current = await evaluate<Record<string, string>>(script);
		if (probeDifferences(previous, current).length === 0) return current;
		if (Date.now() >= deadline) throw new Error("The values did not settle");
		previous = current;
	}
}

export async function settledHostProbeStyles(ctx: ScenarioContext): Promise<Record<string, string>> {
	return settledValues(ctx.evaluate, hostProbeStylesScript());
}

const hostUntouched: Scenario = {
	name: "host-untouched",
	description:
		"the test page's host probes keep every computed style (and ::before/::after) with the settings window open",
	async run(ctx) {
		await ctx.act(installHostProbesScript());
		const before = await settledHostProbeStyles(ctx);
		await openSettings(ctx);
		await ctx.until(shownScript(WINDOW), "the settings window");
		const after = await ctx.evaluate<Record<string, string>>(hostProbeStylesScript());
		expect(Object.keys(before).length > 0, "the host probes are on the page");
		const differences = probeDifferences(before, after);
		expect(
			differences.length === 0,
			`${differences.length} probe styles differ, first: ${differences.slice(0, 20).join(" | ")}`,
		);
	},
};

export const SCENARIOS: Scenario[] = [
	...SAVES_SCENARIOS,
	...EDITOR_SCENARIOS,
	settingsOpen,
	settingApplies,
	settingsNav,
	themes,
	customize,
	tutorial,
	optionsPage,
	uiIsolated,
	hostUntouched,
	...MULTI_SCENARIOS,
	...APP_SCENARIOS,
	...PACK_SCENARIOS,
	...PACK_SECURITY_SCENARIOS,
];

// ============================
// Running
// ============================

/** Engine class names are written as "styleshift-..." in scenarios; the build gives them the project id as prefix. */
export function scopedExpression(expression: string, prefix: string): string {
	return expression.replaceAll(ENGINE_TOKEN, prefix);
}

/** The context of one extension: the first one is the default that the plain steps drive. */
export function scenarioContext(
	d: Driver,
	browser: BrowserName,
	pageUrl: string,
	extensions: ExtensionInfo[],
): ScenarioContext {
	return contextFor(d, browser, pageUrl, extensions, extensions[0]);
}

function extensionNamed(extensions: ExtensionInfo[], id: string): ExtensionInfo {
	const found = extensions.find((extension) => extension.id === id);
	if (!found) throw new Error(`No extension "${id}" in this scenario`);
	return found;
}

function contextFor(
	d: Driver,
	browser: BrowserName,
	pageUrl: string,
	extensions: ExtensionInfo[],
	own: ExtensionInfo,
): ScenarioContext {
	const origin = new URL(pageUrl).origin;
	const evaluate = <T>(expression: string) => d.evaluate<T>(scopedExpression(expression, own.prefix));
	return {
		d,
		browser,
		pageUrl,
		origin,
		prefix: own.prefix,
		extension(id) {
			return contextFor(d, browser, pageUrl, extensions, extensionNamed(extensions, id));
		},
		async storage() {
			return d.extensionEvaluate<string>(STORED_SETTINGS_SCRIPT, own.name);
		},
		evaluate,
		async shot(name, selector) {
			await this.until(shownScript(selector), `${selector} to be shown`);
			const file = path.join(OUT_DIR, `${browser}-${name}.png`);
			await Bun.$`mkdir -p ${OUT_DIR}`.quiet();
			await d.screenshot(file);
			return file;
		},
		async command(name) {
			await d.extensionEvaluate(appCommandScript(origin, name), own.name);
		},
		async until(expression, label) {
			const deadline = Date.now() + STEP_TIMEOUT_MS;
			let lastError: unknown = null;
			for (;;) {
				const value = await evaluate<unknown>(expression).catch((error) => {
					lastError = error;
					return false;
				});
				if (value) return;
				if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}${lastErrorNote(lastError)}`);
				await Bun.sleep(50);
			}
		},
		async act(expression) {
			return evaluate(expression);
		},
	};
}
