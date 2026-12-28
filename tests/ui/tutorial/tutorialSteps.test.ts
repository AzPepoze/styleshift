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

test("the tutorial starts with the open-settings step, then the project's steps", async () => {
	const { setProject } = await import("#runtime/project");
	const { getTutorialSteps } = await import("#ui/tutorial/tutorialSteps");
	setProject({ items: [] });
	expect(getTutorialSteps().map((step) => step.id)).toEqual(["open-settings"]);
	setProject({ items: [], tutorial: { steps: [BASE_STEP] } });
	expect(getTutorialSteps().map((step) => step.id)).toEqual(["open-settings", BASE_STEP.id]);
});

test("the open-settings hint sets the text and the spotlight selector; no selector means no spotlight", async () => {
	const { openSettingsStep, hasSpotlight } = await import("#ui/tutorial/tutorialSteps");
	const spotlit = openSettingsStep({ selector: "#gear", text: "Click the gear." });
	expect(spotlit.body).toBe("Click the gear.");
	expect(hasSpotlight(spotlit)).toBe(true);
	const centred = openSettingsStep({ text: "Use the shortcut." });
	expect(centred.body).toBe("Use the shortcut.");
	expect(hasSpotlight(centred)).toBe(false);
});
