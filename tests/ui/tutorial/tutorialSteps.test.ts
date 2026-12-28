// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { hasSpotlight, requiresSettingsPanel } from "#ui/tutorial/tutorialSteps";

const BASE_STEP = { id: "step", tier: "core", title: "Title", accent: "#000000", body: "Body", bullets: [] };

test("a step with a target selector is spotlighted unless spotlight is turned off", () => {
	expect(hasSpotlight({ ...BASE_STEP, targetSelector: "#target" })).toBe(true);
	expect(hasSpotlight({ ...BASE_STEP, targetSelector: "#target", spotlight: false })).toBe(false);
	expect(hasSpotlight(BASE_STEP)).toBe(false);
});

test("a step that names a panel category needs the settings panel", () => {
	expect(requiresSettingsPanel({ ...BASE_STEP, panelCategory: "Any" })).toBe(true);
	expect(requiresSettingsPanel({ ...BASE_STEP, show: { panelCategory: "Any" } })).toBe(true);
	expect(requiresSettingsPanel(BASE_STEP)).toBe(false);
});

test("the tutorial steps are the ones the project defines, and none without a tutorial", async () => {
	const { setProject } = await import("#runtime/project");
	const { getTutorialSteps } = await import("#ui/tutorial/tutorialSteps");
	setProject({ items: [] });
	expect(getTutorialSteps()).toEqual([]);
	setProject({ items: [], tutorial: { steps: [BASE_STEP] } });
	expect(getTutorialSteps()).toEqual([BASE_STEP]);
});
