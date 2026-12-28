// Commands the page receives from the background (keyboard shortcuts and menus).
export type AppCommand = "toggle_enable" | "toggle_dev_mode" | "toggle_customize" | "toggle_settings";

// Requests the page sends to the background through Platform.send.
export type BackgroundCommand = "openSettingPage" | "getCommands" | "editCommands";

export const APP_COMMANDS: readonly AppCommand[] = [
	"toggle_enable",
	"toggle_dev_mode",
	"toggle_customize",
	"toggle_settings",
];

export function isAppCommand(value: unknown): value is AppCommand {
	return APP_COMMANDS.includes(value as AppCommand);
}
