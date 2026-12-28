import { storeEvents } from "./events";
import { names } from "../names";

export const STORE_MESSAGE_SOURCE = names.storeMessageSource;
export const STORE_MESSAGE_DIRECTION = "ext-to-page";

export type StoreReplyType = typeof storeEvents.ready | typeof storeEvents.installStatus;
export type StoreReplyDetail = { themeId?: string; isInstalled?: boolean };

export function postReplyToStore(type: StoreReplyType, detail?: StoreReplyDetail): void {
	window.postMessage(
		{ source: STORE_MESSAGE_SOURCE, direction: STORE_MESSAGE_DIRECTION, type, detail: detail ?? {} },
		window.location.origin,
	);
}
