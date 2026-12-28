// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { startsHidden, visibleGroupHeaders } from "#ui/settings/groupVisibility";

const look = { type: "subText", text: "Look" };
const blur = { type: "numberSlide", id: "Blur", hideWhenUnmet: true };
const smooth = { type: "numberSlide", id: "Smooth", hideWhenUnmet: true };
const toggle = { type: "checkbox", id: "Ambient" };
const performance = { type: "subText", text: "Performance" };
const engine = { type: "dropdown", id: "Engine" };
const version = { type: "subText", text: "Version 1.0.0" };

const hiddenIds = (hidden: string[]) => (setting: any) => hidden.includes(setting.id);

test("header hides when every setting below it is hidden", () => {
	const settings = [toggle, look, blur, smooth];
	const shown = visibleGroupHeaders(settings, hiddenIds(["Blur", "Smooth"]));
	expect(shown.has(look)).toBe(false);
});

test("header shows when one setting below it is visible", () => {
	const settings = [toggle, look, blur, smooth];
	const shown = visibleGroupHeaders(settings, hiddenIds(["Blur"]));
	expect(shown.has(look)).toBe(true);
});

test("each header is judged on its own group only", () => {
	const settings = [toggle, look, blur, performance, engine];
	const shown = visibleGroupHeaders(settings, hiddenIds(["Blur", "Engine"]));
	expect(shown.has(look)).toBe(false);
	expect(shown.has(performance)).toBe(false);
	const onlyEngineHidden = visibleGroupHeaders(settings, hiddenIds(["Engine"]));
	expect(onlyEngineHidden.has(performance)).toBe(false);
	expect(onlyEngineHidden.has(look)).toBe(true);
});

test("header with no settings below it is hidden", () => {
	const shown = visibleGroupHeaders([toggle, look], () => false);
	expect(shown.has(look)).toBe(false);
});

test("settings above the first header never make a header visible", () => {
	const shown = visibleGroupHeaders([toggle, look, blur], hiddenIds(["Blur"]));
	expect(shown.size).toBe(0);
});

test("a category of only headers shows them", () => {
	const shown = visibleGroupHeaders([version], () => false);
	expect(shown.has(version)).toBe(true);
});

test("a hidden group stays hidden when its category has other settings", () => {
	const shown = visibleGroupHeaders([look, blur], hiddenIds(["Blur"]));
	expect(shown.has(look)).toBe(false);
});

test("a setting that starts out hidden counts as hidden until it reports in", () => {
	expect(startsHidden(blur)).toBe(true);
	expect(startsHidden(toggle)).toBe(false);
});
