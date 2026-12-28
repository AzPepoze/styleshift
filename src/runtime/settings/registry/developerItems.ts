import { getRootValue } from "../../storage/manager";
import { exportThemeWithSelection } from "../../theme/exporter";
import { importThemeZipWithWorkflow } from "../../theme/importer";
import { createError, createNotification, createSuccess, createWarning } from "../../helpers/notifications";
import { type Category } from "../types/styleshiftTypes";
import { showAlert, showSelection, showUserConfirmation, showUserPrompt } from "#ui/window/windowFactory";

type DevCategory = Category;

const devOnlyItems: DevCategory[] = [
	{
		category: { icon: "swap_vert", label: "Import or export theme" },
		settings: [
			{
				type: "button",
				id: "ExportZipFileButton",
				name: "Export active theme",
				description: "Exports your currently active theme configuration to clipboard or ZIP file.",
				color: "#1a34ffff",
				fontSize: 15,
				clickFunction: async function () {
					const activeThemeId = await getRootValue("activeTheme");
					const themes = (await getRootValue("themes")) || [];
					const theme = themes.find((t: any) => t.themeId === activeThemeId);
					if (theme) {
						await exportThemeWithSelection(activeThemeId, theme.themeName, theme);
					} else {
						const currentSettings = await getRootValue("currentSettings");
						const addOnItems = await getRootValue("addOnItems");
						await exportThemeWithSelection("current", "Current Theme", { currentSettings, addOnItems });
					}
				},
				align: "center",
				icon: "publish",
			},
			{
				type: "button",
				id: "ImportZipFileButton",
				name: "Import theme file",
				description: "Imports a theme configuration from a ZIP file into your Theme Manager.",
				color: "#1a34ffff",
				fontSize: 15,
				clickFunction: async function () {
					await importThemeZipWithWorkflow();
				},
				align: "center",
				icon: "download",
			},
		],
	},
	{
		category: { icon: "science", label: "Test" },
		settings: [
			{
				type: "button",
				id: "TestNotificationButton",
				name: "Test Notification",
				description: "Fires a standard notification with an icon.",
				clickFunction: () =>
					createNotification({
						icon: "notifications",
						iconColor: "#7f5db7",
						title: "Test Notification",
						content: "This is a test notification.",
						timeout: 5000,
					}),
				color: "#7f5db7",
				fontSize: 15,
				align: "left",
				icon: "notifications",
			},
			{
				type: "button",
				id: "TestSuccessNotificationButton",
				name: "Test Success",
				description: "Fires a success notification.",
				clickFunction: () => createSuccess("Test success message."),
				color: "#4caf50",
				fontSize: 15,
				align: "left",
				icon: "check_circle",
			},
			{
				type: "button",
				id: "TestWarningNotificationButton",
				name: "Test Warning",
				description: "Fires a warning notification.",
				clickFunction: () => createWarning("Test warning message."),
				color: "#ff9800",
				fontSize: 15,
				align: "left",
				icon: "warning",
			},
			{
				type: "button",
				id: "TestErrorNotificationButton",
				name: "Test Error",
				description: "Fires an error notification.",
				clickFunction: () => createError("Test error message."),
				color: "#f44336",
				fontSize: 15,
				align: "left",
				icon: "error",
			},
			{
				type: "button",
				id: "TestAlertButton",
				name: "Test Alert",
				description: "Opens an alert dialog with one OK button.",
				clickFunction: () => showAlert("This is a test alert.", "Test Alert"),
				color: "#7f5db7",
				fontSize: 15,
				align: "left",
				icon: "info",
			},
			{
				type: "button",
				id: "TestConfirmButton",
				name: "Test Confirm",
				description: "Opens a confirm dialog with Confirm and Cancel.",
				clickFunction: () => showUserConfirmation("This is a test confirmation.", "Test Confirm"),
				color: "#4caf50",
				fontSize: 15,
				align: "left",
				icon: "help",
			},
			{
				type: "button",
				id: "TestSelectionButton",
				name: "Test Selection",
				description: "Opens a selection dialog with several choices.",
				clickFunction: () =>
					showSelection("Pick one option.", "Test Selection", [
						{ label: "Option A", description: "The first choice." },
						{ label: "Option B", description: "The second choice." },
					]),
				color: "#ff9800",
				fontSize: 15,
				align: "left",
				icon: "list",
			},
			{
				type: "button",
				id: "TestPromptButton",
				name: "Test Prompt",
				description: "Opens a text prompt dialog.",
				clickFunction: () => showUserPrompt("Test Prompt", "Type something...", ""),
				color: "#2196f3",
				fontSize: 15,
				align: "left",
				icon: "edit_note",
			},
		],
	},
];

export function getDeveloperItems(): DevCategory[] {
	return [...devOnlyItems];
}
