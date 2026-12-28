/// <reference types="bun" />
import { APP_PROJECT, ScenarioSkipped } from "./runner";
import {
	type Scenario,
	type ScenarioContext,
	BODY_OUTLINE_SOLID,
	SETTINGS_WINDOW,
	WINDOW,
	clickSettingCheckbox,
	expect,
	openSettings,
	shownScript,
	visibleScript,
} from "./scenarios";
import {
	STARTER_PROJECT,
	buildPack,
	installPack,
	type PackObject,
	openManagerPage,
	packContext,
	packForTestPage,
	readAllStorage,
	sendPackCommand,
} from "./packs";

// ============================
// Config
// ============================

const STARTER_CHECKBOX = "Enable starter CSS";
const PACK_KEY_PREFIX = "pack:";
/** The gap between a window and the page edge it is set against, in px. */
const EDGE_MARGIN_PX = 24;
/** The top of both windows when they are set side by side, in px. */
const WINDOW_TOP_PX = 80;
const TITLE_BUTTONS = ["minimize", "maximize", "close"];
/** The biggest gap, in px, between the tops of the title bar buttons for them to count as one row. */
const TITLE_ROW_TOLERANCE_PX = 2;

// ============================
// Helpers
// ============================

/** Opens StyleShift's own settings window only when it is not open, so a toggle does not close it. */
async function ensureSettingsWindow(ctx: ScenarioContext): Promise<void> {
	const shown = await ctx.evaluate<boolean>(visibleScript(SETTINGS_WINDOW));
	if (!shown) await openSettings(ctx);
}

/** Lists the storage keys whose value differs between two snapshots. */
function changedKeys(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
	const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
	return [...keys].filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
}

/** JS: moves the window that holds the first match of `selector` to the left or right edge of the page, at the same top. */
function placeWindowScript(selector: string, edge: "left" | "right"): string {
	const left = edge === "left" ? `${EDGE_MARGIN_PX}` : `innerWidth - win.offsetWidth - ${EDGE_MARGIN_PX}`;
	return `(() => {
		const win = document.querySelector(${JSON.stringify(selector)}).closest(${JSON.stringify(WINDOW)});
		win.style.transition = "none";
		win.style.translate = "0px 0px";
		const base = win.getBoundingClientRect();
		const target = ${left};
		win.style.translate = (target - base.left) + "px " + (${WINDOW_TOP_PX} - base.top) + "px";
		win.getBoundingClientRect();
		win.style.transition = "";
		return true;
	})()`;
}

/** Whether the storage snapshot holds the starter pack's checkbox under the pack's own key. */
function savedCheckbox(storage: Record<string, unknown>, pack: PackObject): boolean {
	const packArea = storage[`${PACK_KEY_PREFIX}${pack.id}`] as Record<
		string,
		{ currentSettings?: Record<string, unknown> }
	>;
	return packArea?.[pack.id]?.currentSettings?.EnableStarterCss === true;
}

/** JS: the computed background of the first window of the page (its color and image). */
function windowBackgroundScript(): string {
	return `(() => {
		const style = getComputedStyle(document.querySelector(${JSON.stringify(WINDOW)}));
		return { color: style.backgroundColor, image: style.backgroundImage };
	})()`;
}

/** Whether a computed background paints anything: a background image, or a color with an alpha above 0. */
export function paintsBackground(style: { color: string; image: string }): boolean {
	if (style.image !== "none") return true;
	if (style.color === "transparent") return false;
	const channels = style.color
		.replace(/^rgba?\(|\)$/g, "")
		.split(/[\s,/]+/)
		.filter(Boolean);
	const alpha = channels.length === 4 ? Number(channels[3]) : 1;
	return alpha > 0;
}

/** JS: the top edges of the minimize, maximize and close buttons in the window that holds the settings window. */
function titleButtonTopsScript(): string {
	return `(() => {
		const win = document.querySelector(${JSON.stringify(SETTINGS_WINDOW)}).closest(${JSON.stringify(WINDOW)});
		return ${JSON.stringify(TITLE_BUTTONS)}.map((name) => win.querySelector(".control-btn." + name).getBoundingClientRect().top);
	})()`;
}

/** Checks that the title bar buttons of one window sit in one row. */
function expectTitleRow(tops: number[], windowName: string): void {
	const gap = Math.max(...tops) - Math.min(...tops);
	expect(
		gap <= TITLE_ROW_TOLERANCE_PX,
		`the title bar buttons of ${windowName} are not in one row, tops: ${tops.join(", ")}`,
	);
}

/** Sets the pack's settings window to the left edge and StyleShift's to the right, so both are visible in one shot. */
async function placeSideBySide(ctx: ScenarioContext, starter: ScenarioContext): Promise<void> {
	await starter.act(placeWindowScript(SETTINGS_WINDOW, "left"));
	await ctx.act(placeWindowScript(SETTINGS_WINDOW, "right"));
}

// ============================
// Scenarios
// ============================

const packRuns: Scenario = {
	name: "pack-runs",
	description:
		"the starter pack installs and boots, its setting changes the page and survives a reload, its settings window opens next to StyleShift's, and its data is only under pack:<id>",
	builds: [{ project: APP_PROJECT }],
	async run(ctx) {
		const pack = packForTestPage(await buildPack(STARTER_PROJECT));
		const starter = packContext(ctx, pack);
		const before = await readAllStorage(ctx);

		await openManagerPage(ctx);
		await installPack(ctx, pack);
		await ctx.d.reload();

		await sendPackCommand(ctx, pack.id, "toggle_settings");
		await starter.until(visibleScript(SETTINGS_WINDOW), "the pack's settings window");
		await ensureSettingsWindow(ctx);
		await ctx.shot("pack-runs", SETTINGS_WINDOW);
		await starter.until(shownScript(SETTINGS_WINDOW), "the pack's settings window to finish opening");
		await placeSideBySide(ctx, starter);
		await ctx.until(shownScript(SETTINGS_WINDOW), "StyleShift's settings window beside the pack's");
		await starter.shot("pack-beside-styleshift", SETTINGS_WINDOW);
		const packBackground = await starter.evaluate<{ color: string; image: string }>(windowBackgroundScript());
		expect(paintsBackground(packBackground), `the pack's window is see-through: ${JSON.stringify(packBackground)}`);
		expectTitleRow(await starter.evaluate<number[]>(titleButtonTopsScript()), "the pack's window");
		expectTitleRow(await ctx.evaluate<number[]>(titleButtonTopsScript()), "StyleShift's window");

		await clickSettingCheckbox(starter, STARTER_CHECKBOX);
		await starter.until(BODY_OUTLINE_SOLID, "the body outline from the pack's setting");
		await ctx.d.reload();
		await starter.until(BODY_OUTLINE_SOLID, "the body outline from the pack's setting after reload");

		const after = await readAllStorage(ctx);
		const changed = changedKeys(before, after);
		expect(
			JSON.stringify(changed) === JSON.stringify([`${PACK_KEY_PREFIX}${pack.id}`]),
			`only pack:${pack.id} may change, changed: ${changed.join(", ")}`,
		);
		expect(savedCheckbox(after, pack), "the pack saved its checkbox under its own key");
	},
};

const packRestart: Scenario = {
	name: "pack-restart",
	description:
		"with the extension background stopped, a pack setting changed in the page is saved, and sendPackCommand works after the pack reconnects",
	builds: [{ project: APP_PROJECT }],
	async run(ctx) {
		if (!ctx.d.stopBackground) throw new ScenarioSkipped(`${ctx.browser} cannot stop the extension background here`);
		const pack = packForTestPage(await buildPack(STARTER_PROJECT));
		const starter = packContext(ctx, pack);

		await openManagerPage(ctx);
		await installPack(ctx, pack);
		await ctx.d.reload();
		await sendPackCommand(ctx, pack.id, "toggle_settings");
		await starter.until(visibleScript(SETTINGS_WINDOW), "the pack's settings window");

		await ctx.d.stopBackground();
		await clickSettingCheckbox(starter, STARTER_CHECKBOX);
		await starter.until(BODY_OUTLINE_SOLID, "the body outline from the pack's setting after the stop");
		expect(savedCheckbox(await readAllStorage(ctx), pack), "the pack saved its checkbox after the stop");

		await sendPackCommand(ctx, pack.id, "toggle_settings");
		await starter.until(`!(${visibleScript(SETTINGS_WINDOW)})`, "the pack's settings window to close again");
	},
};

export const PACK_SCENARIOS: Scenario[] = [packRuns, packRestart];
