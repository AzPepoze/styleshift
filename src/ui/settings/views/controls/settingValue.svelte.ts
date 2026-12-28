import { getFromStorage } from "#runtime/storage/manager";
import { registerSettingListener, unregisterSettingListener } from "#runtime/settings/engine/functions";

// ============================
// Main logic
// ============================

/**
 * Gives a control the stored value of its setting and keeps it current: the value is read on mount, then every
 * update of the setting passes its new value to `apply`. The listener is removed when the control is destroyed.
 */
export function followSettingValue(getSettingId: () => string | undefined, apply: (value: any) => void): void {
	$effect(() => {
		const settingId = getSettingId();
		if (!settingId) return;
		const onUpdate = (value: unknown) => {
			if (value !== undefined && value !== null) apply(value);
		};
		registerSettingListener(settingId, onUpdate);
		void getFromStorage(settingId).then(onUpdate);
		return () => unregisterSettingListener(settingId, onUpdate);
	});
}
