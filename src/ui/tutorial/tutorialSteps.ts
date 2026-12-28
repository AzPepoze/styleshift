import { getProject } from "#runtime/project";
import type { ShortcutCommand } from "./tutorialShortcuts";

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

/** The steps the project defines. Empty when the project has no tutorial. */
export function getTutorialSteps(): TutorialStep[] {
	return getProject().tutorial?.steps ?? [];
}
