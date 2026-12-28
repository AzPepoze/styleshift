import { onFunctionEvent } from "../helpers/eventHelpers";
import * as StyleShift_Functions from "../helpers/extensionHelpers";

for (const thisFunctionName of Object.keys(StyleShift_Functions)) {
	onFunctionEvent("StyleShift", thisFunctionName, StyleShift_Functions[thisFunctionName]);
}

(window as any).StyleShift = (window as any).StyleShift || {};
(window as any).StyleShift.functions = StyleShift_Functions;
