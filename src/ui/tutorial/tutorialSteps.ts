import { getProject } from "#runtime/project";
import type { ProjectTutorial } from "#api/types";
import type { ShortcutCommand } from "./tutorialShortcuts";

const OPEN_SETTINGS_ACCENT = "#8b7cf6";
const OPEN_SETTINGS_STEP_ID = "open-settings";

export type TutorialTier = "core" | "optional";

export const PANEL_CATEGORY = {
	quickPalette: "Quick palette",
	customElements: "Custom Elements",
	importExport: "Import or export theme",
	extensionSettings: "Extension settings",
} as const;

export interface TutorialChoice {
	/** Label of the button that continues into the branched content. */
	acceptLabel: string;
	/** Label of the button that skips the branched content. */
	declineLabel: string;
	/**
	 * Step id to jump to when the user declines. When omitted, declining ends
	 * the tutorial with a celebration instead.
	 */
	declineToId?: string;
}

export interface KeyHint {
	command: ShortcutCommand;
	label: string;
}

/** Small diagram shown under the step text instead of a paragraph. */
export type TutorialVisual =
	{ kind: "keys"; items: KeyHint[] } | { kind: "flow"; items: string[] } | { kind: "layout" };

export interface TutorialStep {
	id: string;
	tier: TutorialTier;
	title: string;
	accent: string;
	body: string;
	bullets: string[];
	visual?: TutorialVisual;
	shortcut?: KeyHint;
	panelCategory?: string;
	actionLabel?: string;
	targetSelector?: string;
	spotlight?: boolean;
	requiresDeveloperMode?: boolean;
	choice?: TutorialChoice;
	show?: {
		panelCategory?: string;
		themeTab?: "installed" | "store";
		docs?: boolean;
	};
	secondaryShow?: {
		label: string;
		themeTab?: "installed" | "store";
	};
	try?: "quickCustomize" | "customize" | "themeManager";
}

export function requiresSettingsPanel(step: TutorialStep): boolean {
	return step.panelCategory !== undefined || step.show?.panelCategory !== undefined;
}

export function hasSpotlight(step: TutorialStep): boolean {
	return step.spotlight !== false && step.targetSelector !== undefined;
}

export function needsDeveloperMode(step: TutorialStep): boolean {
	return step.requiresDeveloperMode === true;
}

/**
 * The first step: how to open the settings. The project's hint gives its text and optional spotlight
 * selector (no selector means a centred card). Without a hint the step shows the toggle_settings shortcut.
 */
export function openSettingsStep(hint: ProjectTutorial["openSettingsHint"]): TutorialStep {
	const base = {
		id: OPEN_SETTINGS_STEP_ID,
		tier: "core" as const,
		title: "Open the settings",
		accent: OPEN_SETTINGS_ACCENT,
		bullets: [],
	};
	if (hint) return { ...base, body: hint.text, targetSelector: hint.selector };
	return {
		...base,
		body: "Press the shortcut below to open the settings.",
		visual: { kind: "keys", items: [{ command: "toggle_settings", label: "Open the settings" }] },
	};
}

/** The steps shown in the tutorial: the open-settings step, then the steps the project defines. */
export function getTutorialSteps(): TutorialStep[] {
	const tutorial = getProject().tutorial;
	return [openSettingsStep(tutorial?.openSettingsHint), ...(tutorial?.steps ?? [])];
}
