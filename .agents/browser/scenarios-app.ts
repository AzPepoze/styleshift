/// <reference types="bun" />
import { APP_PROJECT, closeBrowser, openBrowser } from "./runner";
import {
	type Scenario,
	type ScenarioContext,
	SETTINGS_WINDOW,
	SIDEBAR_ITEM,
	visibleScript,
	clickByTextScript,
	clickSettingCheckbox,
	expect,
	openSettings,
	settingFrameScript,
	settledValues,
	shownElementScript,
	WINDOW,
} from "./scenarios";

// ============================
// Config
// ============================

const PAGE_CATEGORY = "Page";
const EXTENSION_CATEGORY = "Extension settings";
const ZOOM_SETTING = "Page zoom";
const FONT_SETTING = "Custom page font";
const SCROLLBARS_SETTING = "Hide scrollbars";
const ENABLE_SETTING = "Enable Extension";
export const ZOOM_VALUE = "150";
const FONT_VALUE = "Georgia, serif";
export const DEFAULT_ZOOM_VALUE = "100";
const DEFAULT_FONT_VALUE = "";
const STEP_TIMEOUT_MS = 15000;
const ZOOM_INPUT = ".styleshift-slider-number-input";
const FONT_INPUT = ".styleshift-input";
const PAGE_SELECTORS = [
	"html",
	"body",
	"h1",
	"h2",
	".card",
	".sample-form",
	".sample-form input",
	".sample-form button",
];
const ZOOM_SET = `parseFloat(getComputedStyle(document.documentElement).zoom) === 1.5`;
const FONT_SET = `getComputedStyle(document.body).fontFamily.includes("Georgia")`;
const SCROLLBARS_SET = `getComputedStyle(document.documentElement).scrollbarWidth === "none"`;

// ============================
// Helpers
// ============================

/** JS: every computed property and box of the elements of PAGE_SELECTORS, keyed by "<selector>[<index>] <property>". */
function pageStylesScript(): string {
	return `(() => {
		const out = {};
		for (const selector of ${JSON.stringify(PAGE_SELECTORS)}) {
			[...document.querySelectorAll(selector)].forEach((el, index) => {
				const style = getComputedStyle(el);
				for (const name of style) out[selector + "[" + index + "] " + name] = style.getPropertyValue(name);
				const box = el.getBoundingClientRect();
				out[selector + "[" + index + "] box"] = [box.x, box.y, box.width, box.height].join(",");
			});
		}
		return out;
	})()`;
}

function describeDifferences(differences: string[]): string {
	return `${differences.length} values differ, first: ${differences.slice(0, 20).join(" | ")}`;
}

/** The property name of a key made by pageStylesScript ("<selector>[<index>] <property>"). */
function propertyOf(key: string): string {
	return key.slice(key.indexOf("] ") + 2);
}

/**
 * Compares two page snapshots. Every value must match, except a custom property (--*) the untouched page does not
 * have: that is added, has no effect until a rule uses it, and is only listed.
 */
export function compareStyles(
	untouched: Record<string, string>,
	fresh: Record<string, string>,
): { differences: string[]; added: string[] } {
	const added = new Set<string>();
	const differences: string[] = [];
	for (const key of new Set([...Object.keys(untouched), ...Object.keys(fresh)])) {
		const name = propertyOf(key);
		if (untouched[key] === undefined && name.startsWith("--")) added.add(name);
		else if (untouched[key] !== fresh[key]) differences.push(`${key}: ${untouched[key]} -> ${fresh[key]}`);
	}
	return { differences, added: [...added].sort() };
}

/** The page styles of the neutral page in a browser with no extension. */
async function untouchedStyles(ctx: ScenarioContext): Promise<Record<string, string>> {
	const plain = await openBrowser(ctx.browser, []);
	try {
		await plain.driver.goto(ctx.pageUrl);
		return await settledValues(<T>(expression: string) => plain.driver.evaluate<T>(expression), pageStylesScript());
	} finally {
		await closeBrowser(plain);
	}
}

async function expectUntouched(ctx: ScenarioContext, untouched: Record<string, string>, label: string): Promise<void> {
	const deadline = Date.now() + STEP_TIMEOUT_MS;
	for (;;) {
		const { differences, added } = compareStyles(
			untouched,
			await ctx.evaluate<Record<string, string>>(pageStylesScript()),
		);
		if (differences.length === 0) {
			console.log(`app-page ${ctx.browser} added custom properties: ${added.join(", ") || "none"}`);
			return;
		}
		if (Date.now() >= deadline) throw new Error(`${label}: ${describeDifferences(differences)}`);
		await Bun.sleep(50);
	}
}

/** Sets a slider's number box as the UI does: its value, then its input and change events. */
export async function setZoom(ctx: ScenarioContext, value: string): Promise<void> {
	await ctx.act(
		`(() => { const input = ${settingFrameScript(ZOOM_SETTING)}.querySelector(${JSON.stringify(ZOOM_INPUT)}); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`,
	);
}

/** Sets a text box as the UI does: its value, then its input and change events. */
async function setFont(ctx: ScenarioContext, value: string): Promise<void> {
	await ctx.act(
		`(() => { const input = ${settingFrameScript(FONT_SETTING)}.querySelector(${JSON.stringify(FONT_INPUT)}); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`,
	);
}

/** Opens the settings window unless it is already open (the toggle command would close it). */
export async function ensureSettings(ctx: ScenarioContext): Promise<void> {
	const open = await ctx.evaluate<boolean>(visibleScript(SETTINGS_WINDOW));
	if (!open) await openSettings(ctx);
}

export async function openPageCategory(ctx: ScenarioContext): Promise<void> {
	await ensureSettings(ctx);
	await ctx.act(clickByTextScript(SIDEBAR_ITEM, PAGE_CATEGORY));
	await ctx.until(shownElementScript(settingFrameScript(FONT_SETTING)), "the Page category");
}

async function openExtensionCategory(ctx: ScenarioContext): Promise<void> {
	await ensureSettings(ctx);
	await ctx.act(clickByTextScript(SIDEBAR_ITEM, EXTENSION_CATEGORY));
	await ctx.until(shownElementScript(settingFrameScript(ENABLE_SETTING)), "the Extension settings category");
}

// ============================
// Scenarios
// ============================

const appPage: Scenario = {
	name: "app-page",
	description:
		"app/ on the neutral page: a fresh install changes nothing; zoom, font and hide scrollbars take effect, survive a reload and reset; Enable Extension off returns the page to untouched and on brings them back",
	builds: [{ project: APP_PROJECT }],
	async run(ctx) {
		const untouched = await untouchedStyles(ctx);
		const fresh = await settledValues(ctx.evaluate, pageStylesScript());
		const { differences: freshDifferences, added } = compareStyles(untouched, fresh);
		console.log(`app-page ${ctx.browser} fresh install added custom properties: ${added.join(", ") || "none"}`);
		expect(freshDifferences.length === 0, `a fresh install changed the page: ${describeDifferences(freshDifferences)}`);

		await openPageCategory(ctx);
		await setZoom(ctx, ZOOM_VALUE);
		await ctx.until(ZOOM_SET, "the page zoom of 150");
		await setFont(ctx, FONT_VALUE);
		await ctx.until(FONT_SET, "the page font");
		await clickSettingCheckbox(ctx, SCROLLBARS_SETTING);
		await ctx.until(SCROLLBARS_SET, "the hidden scrollbars");
		await ctx.act(clickByTextScript(SIDEBAR_ITEM, PAGE_CATEGORY));
		await ctx.until(shownElementScript(settingFrameScript(ZOOM_SETTING)), "the Page category to scroll into view");
		await ctx.shot("app-page-settings", WINDOW);

		await ctx.d.reload();
		await ctx.until(`${ZOOM_SET} && ${FONT_SET} && ${SCROLLBARS_SET}`, "the page settings after a reload");

		await openPageCategory(ctx);
		await setZoom(ctx, DEFAULT_ZOOM_VALUE);
		await setFont(ctx, DEFAULT_FONT_VALUE);
		await clickSettingCheckbox(ctx, SCROLLBARS_SETTING);
		await expectUntouched(ctx, untouched, "the defaults did not return the page to untouched");

		await setZoom(ctx, ZOOM_VALUE);
		await setFont(ctx, FONT_VALUE);
		await clickSettingCheckbox(ctx, SCROLLBARS_SETTING);
		await ctx.until(`${ZOOM_SET} && ${FONT_SET} && ${SCROLLBARS_SET}`, "all three page settings");
		await openExtensionCategory(ctx);
		await clickSettingCheckbox(ctx, ENABLE_SETTING);
		await expectUntouched(ctx, untouched, "Enable Extension off did not return the page to untouched");
		await clickSettingCheckbox(ctx, ENABLE_SETTING);
		await ctx.until(`${ZOOM_SET} && ${FONT_SET} && ${SCROLLBARS_SET}`, "the page settings after Enable Extension on");
	},
};

export const APP_SCENARIOS: Scenario[] = [appPage];
