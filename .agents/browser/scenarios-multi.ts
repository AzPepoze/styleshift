/// <reference types="bun" />
import {
	type Scenario,
	type ScenarioContext,
	DEMO_COLOR_SETTING,
	DEMO_CSS_SETTING,
	SETTINGS_WINDOW,
	SIDEBAR_ITEM,
	WINDOW,
	clickByTextScript,
	clickSettingCheckbox,
	expect,
	openSettings,
	setSettingColor,
	settingFrameScript,
	shownScript,
	shownElementScript,
	visibleScript,
} from "./scenarios";
import { APP_PROJECT, TEST_PROJECT } from "./runner";
import { DEFAULT_ZOOM_VALUE, ZOOM_VALUE, ensureSettings, openPageCategory, setZoom } from "./scenarios-app";

// ============================
// Config
// ============================

const OTHER_ID = "other";
const OTHER_NAME = "Other";
const OTHER_BUILD = { project: TEST_PROJECT, id: OTHER_ID, name: OTHER_NAME };
const FIRST_COLOR = "#00ff00";
const OTHER_COLOR = "#0000ff";
/** JS: the demo checkbox state and color of this extension's settings window. */
function demoStateScript(): string {
	return `(() => ({ checked: ${settingFrameScript(DEMO_CSS_SETTING)}.querySelector(".styleshift-switch-input").checked, color: ${settingFrameScript(DEMO_COLOR_SETTING)}.querySelector(".styleshift-color-input").value }))()`;
}

// ============================
// Helpers
// ============================

/** The checkbox and color of the demo settings as one window shows them. */
async function demoUiState(ctx: ScenarioContext): Promise<string> {
	return JSON.stringify(await ctx.evaluate(demoStateScript()));
}

async function openLook(ctx: ScenarioContext): Promise<void> {
	await openSettings(ctx);
	await ctx.until(shownScript(WINDOW), `the settings window of ${ctx.prefix}`);
	await ctx.act(clickByTextScript(SIDEBAR_ITEM, "Look"));
	await ctx.until(shownElementScript(settingFrameScript(DEMO_CSS_SETTING)), "the demo setting to be shown");
}

// ============================
// Scenarios
// ============================

const twoExtensions: Scenario = {
	name: "two-extensions",
	description:
		"the test project and a copy with another id show their settings windows on one page; changes in one touch nothing in the other, and closing one leaves the other open",
	builds: [{ project: TEST_PROJECT }, OTHER_BUILD],
	async run(ctx) {
		const other = ctx.extension(OTHER_ID);
		await openLook(ctx);
		await openLook(other);
		await ctx.shot("two-extensions", WINDOW);

		const firstStorage = await ctx.storage();
		const otherStorage = await other.storage();
		const otherUiBefore = await demoUiState(other);
		await clickSettingCheckbox(ctx, DEMO_CSS_SETTING);
		await setSettingColor(ctx, DEMO_COLOR_SETTING, FIRST_COLOR);
		await ctx.until(
			`${settingFrameScript(DEMO_CSS_SETTING)}.querySelector(".styleshift-switch-input").checked`,
			"the first checkbox to turn on",
		);
		await ctx.until(demoVariableIs(FIRST_COLOR), "the first extension's color variable to change");
		expect(
			!(await other.evaluate(demoVariableIs(FIRST_COLOR))),
			"the other extension's color variable changed by the first one's color",
		);
		expect(
			await other.evaluate(demoVariableIs(DEFAULT_COLOR)),
			"the other extension's color variable stayed at its default after the first one's color",
		);
		expect(
			(await other.storage()) === otherStorage,
			"the other extension's storage changed by the first one's settings",
		);
		expect(
			(await demoUiState(other)) === otherUiBefore,
			"the other extension's settings window changed by the first one's settings",
		);

		const firstUiBefore = await demoUiState(ctx);
		await clickSettingCheckbox(other, DEMO_CSS_SETTING);
		await setSettingColor(other, DEMO_COLOR_SETTING, OTHER_COLOR);
		await other.until(
			`${settingFrameScript(DEMO_CSS_SETTING)}.querySelector(".styleshift-switch-input").checked`,
			"the other checkbox to turn on",
		);
		await other.until(demoVariableIs(OTHER_COLOR), "the other extension's color variable to change");
		expect(
			!(await ctx.evaluate(demoVariableIs(OTHER_COLOR))),
			"the first extension's color variable changed by the other one's color",
		);
		expect(
			await ctx.evaluate(demoVariableIs(FIRST_COLOR)),
			"the first extension's color variable lost its color after the other one's change",
		);
		expect((await ctx.storage()) !== firstStorage, "the first extension's storage did not record its change");
		expect(
			(await demoUiState(ctx)) === firstUiBefore,
			"the first extension's settings window changed by the other one's settings",
		);
		expect((await ctx.storage()).includes(`"EnableDemoCss":true`), "the first extension saved its checkbox");
		expect((await other.storage()).includes(`"EnableDemoCss":true`), "the other extension saved its checkbox");

		await ctx.command("toggle_settings");
		await ctx.until(`!(${visibleScript(SETTINGS_WINDOW)})`, "the first settings window to close");
		await other.until(visibleScript(SETTINGS_WINDOW), "the other settings window to stay open");
	},
};

const APP_ID = "styleshift";
const DEFAULT_COLOR = "#ff0000";

/** JS: true when the demo color variable of the page is this hex color. */
function demoVariableIs(hex: string): string {
	return `/${hex}|${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}/i.test(getComputedStyle(document.documentElement).getPropertyValue("--styleshift-DemoColor"))`;
}

const zoomIs150 = `parseFloat(getComputedStyle(document.documentElement).zoom) === 1.5`;
const zoomIs100 = `parseFloat(getComputedStyle(document.documentElement).zoom) === 1`;

const twoExtensionsPage: Scenario = {
	name: "two-extensions-page",
	description:
		"the test project and app/ on one page: the demo color and the page zoom take effect together, and setting one back leaves the other's effect in place",
	builds: [{ project: TEST_PROJECT }, { project: APP_PROJECT }],
	async run(ctx) {
		const app = ctx.extension(APP_ID);
		await openLook(ctx);
		await ensureSettings(app);
		await openPageCategory(app);
		await setZoom(app, ZOOM_VALUE);
		await app.until(zoomIs150, "the page zoom of the app");
		await setSettingColor(ctx, DEMO_COLOR_SETTING, FIRST_COLOR);
		await ctx.until(demoVariableIs(FIRST_COLOR), "the demo color of the test project");
		await app.until(zoomIs150, "the page zoom with the demo color set");
		await ctx.shot("two-extensions-page", WINDOW);

		await setSettingColor(ctx, DEMO_COLOR_SETTING, DEFAULT_COLOR);
		await ctx.until(demoVariableIs(DEFAULT_COLOR), "the demo color back to default");
		await app.until(zoomIs150, "the page zoom after the demo color went back");

		await setZoom(app, DEFAULT_ZOOM_VALUE);
		await app.until(zoomIs100, "the page zoom back to 100");
		await ctx.until(demoVariableIs(DEFAULT_COLOR), "the demo color after the page zoom went back");
	},
};

export const MULTI_SCENARIOS: Scenario[] = [twoExtensions, twoExtensionsPage];
