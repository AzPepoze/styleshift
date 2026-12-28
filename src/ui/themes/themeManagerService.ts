import { createStyleShiftWindow } from "../window/windowFactory";
import { settingsUi } from "../settings/settingsApi";
import { mount, unmount } from "svelte";
import ThemeManager from "./views/ThemeManager.svelte";
import ThemePreviewOverlay from "./views/ThemePreviewOverlay.svelte";
import type { PreviewTheme } from "./themeModel";

// ============================
// Types
// ============================

type ThemeTabId = "installed" | "store";

interface ActiveThemeWindow {
	windowInstance: any;
	setTab?: (tab: ThemeTabId) => void;
}

// ============================
// State
// ============================

let activeManagerWindow: ActiveThemeWindow | null = null;
const themeManagerListeners = new Set<(open: boolean) => void>();

// ============================
// Helpers
// ============================

function notifyThemeManagerOpen() {
	for (const listener of themeManagerListeners) listener(isThemeManagerOpen());
}

// ============================
// Main logic
// ============================

export function subscribeThemeManagerOpen(listener: (open: boolean) => void): () => void {
	themeManagerListeners.add(listener);
	listener(isThemeManagerOpen());
	return () => themeManagerListeners.delete(listener);
}

export function isThemeManagerOpen(): boolean {
	return activeManagerWindow !== null;
}

/**
 * Starts closing a Theme Manager window and forgets it at once, so a new one can open before the closing animation ends.
 */
function closeManagerWindow(state: ActiveThemeWindow): void {
	if (activeManagerWindow !== state) return;
	activeManagerWindow = null;
	notifyThemeManagerOpen();
	void state.windowInstance?.closeWindowHandler?.();
}

/**
 * Closes the Theme Manager window if open. Used to end the tutorial trial.
 */
export function closeThemeManager(): void {
	if (activeManagerWindow) closeManagerWindow(activeManagerWindow);
}

/**
 * Opens the Theme Manager window. `onClose` runs when it closes.
 */
export async function showThemeManager(tab: ThemeTabId = "installed", onClose?: () => void) {
	if (activeManagerWindow) {
		activeManagerWindow.setTab?.(tab);
		onClose?.();
		return;
	}

	const themeWindow = await createStyleShiftWindow({
		title: "Theme Manager",
		width: "80%",
		height: "85%",
		center: true,
		onWindowClosed: () => {
			if (activeManagerWindow === activeState) {
				activeManagerWindow = null;
				notifyThemeManagerOpen();
			}
			onClose?.();
		},
	});

	const activeState: ActiveThemeWindow = { windowInstance: themeWindow };
	activeManagerWindow = activeState;
	notifyThemeManagerOpen();

	themeWindow.contentElement.style.padding = "20px";
	themeWindow.contentElement.style.overflowY = "auto";

	settingsUi.renderComponent(
		ThemeManager,
		{
			closeWindow: () => closeManagerWindow(activeState),
			initialTab: tab,
			onRegisterSetTab: (setTabFn: (t: ThemeTabId) => void) => {
				activeState.setTab = setTabFn;
			},
		},
		themeWindow.contentElement,
	);
}

/**
 * Mounts ThemePreviewOverlay directly to document.body at top level outside any window container.
 */
export function openThemePreviewOverlay({
	theme,
	isStoreItem = false,
	isInstalled = false,
	onApply,
	onSave,
}: {
	theme: PreviewTheme;
	isStoreItem?: boolean;
	isInstalled?: boolean;
	onApply: () => void;
	onSave?: () => void;
}) {
	const mountPoint = document.createElement("div");
	mountPoint.className = "styleshift-theme-preview-overlay-mount";
	document.body.appendChild(mountPoint);

	let instance: any;
	let pendingCloseAction: (() => void) | null = null;
	let isCleanedUp = false;

	const cleanup = () => {
		if (isCleanedUp) return;
		isCleanedUp = true;
		if (instance) unmount(instance, { outro: true });
		mountPoint.remove();
	};

	const closeOverlay = (afterClose?: () => void) => {
		pendingCloseAction = afterClose || null;
		if (instance?.close) instance.close();
		else {
			cleanup();
			pendingCloseAction?.();
			pendingCloseAction = null;
		}
	};

	instance = mount(ThemePreviewOverlay, {
		target: mountPoint,
		intro: true,
		props: {
			theme,
			isStoreItem,
			isInstalled,
			isOpen: true,
			onClose: () => {},
			onCloseEnd: () => {
				const action = pendingCloseAction;
				pendingCloseAction = null;
				cleanup();
				action?.();
			},
			onApply: () => closeOverlay(onApply),
			onSave: onSave ? () => onSave() : undefined,
		},
	});
}
