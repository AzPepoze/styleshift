import { getPlatform } from "../../../platform/platform";
import { names } from "../../names";
import { sleep } from "../../helpers/utilities";
import { getDocumentHead } from "../../helpers/domHelpers";
import { getUserSetting } from "../../storage/manager";

let stylesheetHolder: HTMLElement;
let stylesheetHolderConstant: HTMLElement;

export async function injectMaterialIconsStyles() {
	const materialIconsCss = `
		@font-face {
			font-family: "styleshift-icons";
			font-style: normal;
			font-weight: 400;
			font-display: block;
			src:
				url("${getPlatform().assetUrl("assets/fonts/material-icons.woff2")}") format("woff2");
		}
	`;

	const styleElement = createStylesheet("styleshift-icon-font", true);
	styleElement.textContent = materialIconsCss;
}

export async function createStylesheetHolder() {
	stylesheetHolder = document.createElement("fieldset");
	stylesheetHolder.id = `${names.cssPrefix}-stylesheet-holder`;

	if ((await getUserSetting("enableExtension")) == true) {
		showStylesheet();
	} else {
		hideStylesheet();
	}

	stylesheetHolderConstant = document.createElement("fieldset");
	stylesheetHolderConstant.id = `${names.cssPrefix}-stylesheet-holder-constant`;
	setTimeout(async () => {
		(await getDocumentHead()).append(stylesheetHolderConstant);
	}, 1);
}

export function createStylesheet(id: string, constant: boolean = false) {
	const existing = (constant ? stylesheetHolderConstant : stylesheetHolder).querySelector(
		`style[${names.cssPrefix}-style-sheet-id="${id}"]`,
	) as HTMLStyleElement;

	if (existing) {
		return existing;
	}

	const styleSheet = document.createElement("style");
	styleSheet.setAttribute(`${names.cssPrefix}-style-sheet-id`, id);

	if (constant) {
		stylesheetHolderConstant.append(styleSheet);
	} else {
		stylesheetHolder.append(styleSheet);
	}

	return styleSheet;
}

export async function showStylesheet() {
	setTimeout(async () => {
		(await getDocumentHead()).append(stylesheetHolder);
	}, 1);
}

export async function hideStylesheet() {
	if (stylesheetHolder) {
		stylesheetHolder.remove();
	} else {
		await sleep(10);
		await hideStylesheet();
	}
}
