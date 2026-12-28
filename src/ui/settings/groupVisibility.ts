import type { Setting } from "#runtime/settings/types/styleshiftTypes";
import { isSettingHidden } from "./requirementUtils";

export const GROUP_VISIBILITY = Symbol("settings-group-visibility");

export interface GroupVisibility {
	set(setting: Setting, hidden: boolean): void;
	delete(setting: Setting): void;
}

export function isGroupHeader(setting: Setting): boolean {
	return setting.type === "subText";
}

/** Before a setting reports in, it is hidden exactly when its controller starts out hidden. */
export function startsHidden(setting: Setting): boolean {
	return isSettingHidden(setting.hideWhenUnmet, !setting.hideWhenUnmet);
}

// Settings above the first header belong to no group.
export function visibleGroupHeaders(settings: Setting[], isHidden: (setting: Setting) => boolean): Set<Setting> {
	// A category of headers only (the version line) has no settings to judge its headers by, so they all show.
	if (settings.every(isGroupHeader)) return new Set(settings);
	const visible = new Set<Setting>();
	let header: Setting | null = null;
	let headerHasVisible = false;

	for (const setting of settings) {
		if (isGroupHeader(setting)) {
			if (header && headerHasVisible) visible.add(header);
			header = setting;
			headerHasVisible = false;
		} else if (header && !isHidden(setting)) {
			headerHasVisible = true;
		}
	}
	if (header && headerHasVisible) visible.add(header);
	return visible;
}
