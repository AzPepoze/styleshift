/// <reference types="bun" />
import path from "path";
import type { ConsoleLine, Driver } from "./driver";
import { OUT_DIR, type BrowserName } from "./launch";
import { appCommandScript, closeBrowser, openBrowser } from "./runner";
import { SAVES_SCENARIOS } from "./scenarios-saves";

// ============================
// Config
// ============================

const STEP_TIMEOUT_MS = 15000;
const LOGGER_ERROR_TAG = "[ERROR]";
export const ENGINE_TOKEN = "styleshift-";
const TUTORIAL_MAX_STEPS = 30;
const SETTINGS_WINDOW = ".styleshift-settings-main";
const WINDOW = ".styleshift-window-container";
const SIDEBAR_ITEM = ".styleshift-sidebar-item-wrapper";
const DEMO_CSS_SETTING = "Enable demo CSS";
const DEMO_COLOR_SETTING = "Demo color";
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
	run(ctx: ScenarioContext): Promise<void>;
}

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
function visibleScript(selector: string): string {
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
function settingFrameScript(name: string): string {
	return `[...document.querySelectorAll(".styleshift-setting-frame")].filter((frame) => frame.textContent.includes(${JSON.stringify(name)})).sort((a, b) => a.textContent.length - b.textContent.length)[0]`;
}

const BUTTON = ".styleshift-button";
const HIGHLIGHT_LAYER = ".styleshift-highlight-layer";

function sidebarLabelsScript(): string {
	return `[...document.querySelectorAll(${JSON.stringify(SIDEBAR_ITEM)})].map((item) => item.textContent.trim())`;
}

// ============================
// Steps used by many scenarios
// ============================

async function openSettings(ctx: ScenarioContext): Promise<void> {
	await ctx.command("toggle_settings");
	await ctx.until(visibleScript(SETTINGS_WINDOW), "the settings window");
}

async function clickSettingCheckbox(ctx: ScenarioContext, name: string): Promise<void> {
	await ctx.act(`${settingFrameScript(name)}.querySelector(".styleshift-switch-input").click()`);
}

async function setSettingColor(ctx: ScenarioContext, name: string, hex: string): Promise<void> {
	await ctx.act(
		`(() => { const input = ${settingFrameScript(name)}.querySelector(".styleshift-color-input"); input.value = ${JSON.stringify(hex)}; input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`,
	);
}

async function pickDropdownItem(ctx: ScenarioContext, settingName: string, itemText: string): Promise<void> {
	await ctx.act(`${settingFrameScript(settingName)}.querySelector(".styleshift-dropdown-trigger").click()`);
	await ctx.until(`document.querySelector(".styleshift-dropdown-menu") !== null`, "the dropdown menu");
	await ctx.act(clickByTextScript(".styleshift-dropdown-item", itemText));
}

const BODY_OUTLINE_SOLID = `getComputedStyle(document.body).outlineStyle === "solid"`;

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
	description: "checkbox (enableCss), color (varCss) and dropdown change the page; the value survives a reload",
	async run(ctx) {
		await openSettings(ctx);
		await clickSettingCheckbox(ctx, DEMO_CSS_SETTING);
		await ctx.until(BODY_OUTLINE_SOLID, "the body outline from enableCss");
		await setSettingColor(ctx, DEMO_COLOR_SETTING, "#00ff00");
		await ctx.until(
			`/00ff00|0, 255, 0/i.test(getComputedStyle(document.documentElement).getPropertyValue("--demo-color"))`,
			"the --demo-color variable",
		);
		await pickDropdownItem(ctx, DEMO_MODE_SETTING, "Second");
		await ctx.until(
			`document.querySelector(".styleshift-dropdown-trigger .current-value")?.textContent.includes("Second")`,
			"the dropdown value",
		);
		await ctx.d.reload();
		await ctx.until(BODY_OUTLINE_SOLID, "the body outline after reload");
		await ctx.until(
			`/00ff00|0, 255, 0/i.test(getComputedStyle(document.documentElement).getPropertyValue("--demo-color"))`,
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
	description: "the extension's settings page opens and a value changed there is saved",
	async run(ctx) {
		if (ctx.d.switchToTab) {
			await openSettings(ctx);
			await ctx.act(clickByTextScript(BUTTON, "Full Settings Page"));
			await ctx.d.switchToTab("setting/styleshift.html");
		} else {
			const pageUrl = await ctx.d.extensionEvaluate<string>(`chrome.runtime.getURL("setting/styleshift.html")`);
			await ctx.d.goto(pageUrl);
		}
		await ctx.until(visibleScript(SETTINGS_WINDOW), "the settings window on the options page");
		await ctx.shot("options-page", WINDOW);
		await clickSettingCheckbox(ctx, DEMO_CSS_SETTING);
		await ctx.until(
			`[...document.querySelectorAll(".styleshift-setting-frame")].some((f) => f.textContent.includes(${JSON.stringify(DEMO_CSS_SETTING)}))`,
			"the demo setting on the options page",
		);
		await ctx.until(
			`${settingFrameScript(DEMO_CSS_SETTING)}.querySelector(".styleshift-switch-input").checked`,
			"the demo checkbox to be on after the click",
		);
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

const HOST_PROBES = [
	".cm-editor",
	".material-icons",
	".arrow-icon",
	".fullscreen",
	".mini",
	".control-btn",
	".below-tooltip",
];
const HOST_PROBE_PROPERTIES = ["color", "font-family", "font-size", "position", "padding", "background"];

/** JS: computed values of the host probe properties for the first element of each probe selector. */
function hostProbeStylesScript(): string {
	return `(() => {
		const probes = ${JSON.stringify(HOST_PROBES)};
		const props = ${JSON.stringify(HOST_PROBE_PROPERTIES)};
		return Object.fromEntries(probes.map((selector) => {
			const el = document.querySelector(selector);
			if (!el) return [selector, null];
			const style = getComputedStyle(el);
			return [selector, Object.fromEntries(props.map((name) => [name, style.getPropertyValue(name)]))];
		}));
	})()`;
}

/** Host probe styles on the test page in a fresh browser that has no extension. */
async function hostProbeStylesWithoutExtension(ctx: ScenarioContext): Promise<unknown> {
	const opened = await openBrowser(ctx.browser, []);
	try {
		await opened.driver.goto(ctx.pageUrl);
		return await opened.driver.evaluate(hostProbeStylesScript());
	} finally {
		await closeBrowser(opened);
	}
}

const hostUntouched: Scenario = {
	name: "host-untouched",
	description: "the test page's host probes keep their computed styles with the settings window open",
	async run(ctx) {
		const withoutExtension = await hostProbeStylesWithoutExtension(ctx);
		await openSettings(ctx);
		await ctx.until(shownScript(WINDOW), "the settings window");
		const withExtension = await ctx.evaluate<unknown>(hostProbeStylesScript());
		expect(
			JSON.stringify(withoutExtension) === JSON.stringify(withExtension),
			`probe styles differ: without ${JSON.stringify(withoutExtension)} with ${JSON.stringify(withExtension)}`,
		);
	},
};

export const SCENARIOS: Scenario[] = [
	...SAVES_SCENARIOS,
	settingsOpen,
	settingApplies,
	settingsNav,
	themes,
	customize,
	tutorial,
	optionsPage,
	uiIsolated,
	hostUntouched,
];

// ============================
// Running
// ============================

/** Engine class names are written as "styleshift-..." in scenarios; the build gives them the project id as prefix. */
export function scopedExpression(expression: string, prefix: string): string {
	return expression.replaceAll(ENGINE_TOKEN, prefix);
}

export function scenarioContext(d: Driver, browser: BrowserName, pageUrl: string, prefix: string): ScenarioContext {
	const origin = new URL(pageUrl).origin;
	const evaluate = <T>(expression: string) => d.evaluate<T>(scopedExpression(expression, prefix));
	return {
		d,
		browser,
		pageUrl,
		origin,
		evaluate,
		async shot(name, selector) {
			await this.until(shownScript(selector), `${selector} to be shown`);
			const file = path.join(OUT_DIR, `${browser}-${name}.png`);
			await Bun.$`mkdir -p ${OUT_DIR}`.quiet();
			await d.screenshot(file);
			return file;
		},
		async command(name) {
			await d.extensionEvaluate(appCommandScript(origin, name));
		},
		async until(expression, label) {
			const deadline = Date.now() + STEP_TIMEOUT_MS;
			for (;;) {
				const value = await evaluate<unknown>(expression).catch(() => false);
				if (value) return;
				if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}`);
				await Bun.sleep(50);
			}
		},
		async act(expression) {
			return evaluate(expression);
		},
	};
}
