/// <reference types="bun" />
import { waitFor } from "./launch";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ============================
// Config
// ============================

const REPLY_TIMEOUT_MS = 10000;
const TARGET_TIMEOUT_MS = 15000;
const POLL_MS = 10;
const BACKGROUND_PAGE_FILE = "_generated_background_page.html";

// ============================
// Types
// ============================

/** One Remote Debugging Protocol packet. Every packet has `from` except the greeting, which has `applicationType`. */
export interface RdpPacket {
	from?: string;
	type?: string;
	[key: string]: any;
}

export interface RdpConnection {
	send(packet: object): void;
	/** Resolves with the first received packet that matches, and removes it from the inbox. Rejects after `timeoutMs`. */
	take(match: (packet: RdpPacket) => boolean, label: string, timeoutMs?: number): Promise<RdpPacket>;
	close(): void;
}

interface AddonTarget {
	descriptor: string;
	backgroundUrl: string;
}

// ============================
// Pure helpers
// ============================

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const COLON = encoder.encode(":")[0];

/** Frames one packet as `<utf8 byte length>:<json>`. */
export function encodeFrame(packet: object): Uint8Array {
	const body = encoder.encode(JSON.stringify(packet));
	const head = encoder.encode(`${body.length}:`);
	const frame = new Uint8Array(head.length + body.length);
	frame.set(head, 0);
	frame.set(body, head.length);
	return frame;
}

function concatBytes(a: Uint8Array<ArrayBuffer>, b: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
	const joined = new Uint8Array(a.length + b.length);
	joined.set(a, 0);
	joined.set(b, a.length);
	return joined;
}

/** Cuts packets out of a byte stream. A packet split over several chunks waits until its last byte arrives. */
export class FrameReader {
	private pending: Uint8Array<ArrayBuffer> = new Uint8Array(0);

	push(chunk: Uint8Array<ArrayBuffer>): RdpPacket[] {
		this.pending = concatBytes(this.pending, chunk);
		const packets: RdpPacket[] = [];
		for (let body = this.takeBody(); body !== null; body = this.takeBody()) {
			packets.push(JSON.parse(decoder.decode(body)));
		}
		return packets;
	}

	private takeBody(): Uint8Array<ArrayBuffer> | null {
		const colon = this.pending.indexOf(COLON);
		if (colon === -1) return null;
		const length = Number(decoder.decode(this.pending.subarray(0, colon)));
		if (!Number.isInteger(length) || length < 0) throw new Error("Firefox debugger sent a broken frame header");
		const end = colon + 1 + length;
		if (this.pending.length < end) return null;
		const body = this.pending.slice(colon + 1, end);
		this.pending = this.pending.slice(end);
		return body;
	}
}

/** The script the add-on runs: its value as JSON, or its error message, so every result is one plain string. */
export function extensionScript(expression: string): string {
	return `(async () => {
		try {
			return JSON.stringify({ value: await (${expression}) });
		} catch (error) {
			return JSON.stringify({ error: String(error?.message ?? error) });
		}
	})()`;
}

/** Turns the string from extensionScript back into the value, and throws on the script's error. */
export function parseExtensionResult(text: string): unknown {
	const envelope = JSON.parse(text);
	if (typeof envelope.error === "string") throw new Error(`Extension script failed: ${envelope.error}`);
	return envelope.value;
}

// ============================
// Connection
// ============================

/** Opens the debugger socket and waits for the greeting. `onPacket` sees every packet as it arrives. */
export async function connectRdp(
	port: number,
	onPacket: (packet: RdpPacket) => void = () => {},
): Promise<RdpConnection> {
	const inbox: RdpPacket[] = [];
	const reader = new FrameReader();
	const socket = await Bun.connect({
		hostname: "127.0.0.1",
		port,
		socket: {
			data(_socket, chunk) {
				for (const packet of reader.push(new Uint8Array(chunk))) {
					onPacket(packet);
					inbox.push(packet);
				}
			},
			error() {},
			close() {},
		},
	});

	const take = async (match: (packet: RdpPacket) => boolean, label: string, timeoutMs = REPLY_TIMEOUT_MS) => {
		const deadline = Date.now() + timeoutMs;
		for (;;) {
			const index = inbox.findIndex(match);
			if (index !== -1) return inbox.splice(index, 1)[0];
			if (Date.now() >= deadline) throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`);
			await sleep(POLL_MS);
		}
	};

	await take((packet) => packet.applicationType !== undefined, "the Firefox debugger greeting");
	return {
		send(packet) {
			socket.write(encodeFrame(packet));
		},
		take,
		close() {
			socket.end();
		},
	};
}

// ============================
// Extension lookup
// ============================

/** Finds the add-on with this manifest name and returns its descriptor actor and its background page URL. */
async function findAddon(rdp: RdpConnection, name: string): Promise<AddonTarget> {
	rdp.send({ to: "root", type: "listAddons" });
	const listing = await rdp.take((packet) => Array.isArray(packet.addons), "the add-on list");
	const addon = listing.addons.find((entry: any) => entry.name === name);
	if (!addon) throw new Error(`Firefox has no add-on named "${name}". Build it and start the browser again.`);
	return {
		descriptor: addon.actor,
		backgroundUrl: addon.manifestURL.replace(/manifest\.json$/, BACKGROUND_PAGE_FILE),
	};
}

/** Watches the add-on's frames and returns the console actor of its background page. */
async function findBackgroundConsole(rdp: RdpConnection, addon: AddonTarget): Promise<string> {
	rdp.send({ to: addon.descriptor, type: "getWatcher", isServerTargetSwitchingEnabled: true });
	const watcher = await rdp.take((packet) => packet.from === addon.descriptor, "the add-on watcher");
	rdp.send({ to: watcher.actor, type: "watchTargets", targetType: "frame" });
	const available = await rdp.take(
		(packet) => packet.type === "target-available-form" && packet.target?.url === addon.backgroundUrl,
		"the add-on background page",
		TARGET_TIMEOUT_MS,
	);
	return available.target.consoleActor;
}

// ============================
// Tab console
// ============================

/** A console of one tab. Firefox refuses script.evaluate on extension pages, so the tab is run through its console actor. */
export interface TabConsole {
	browsingContextID: number;
	evaluate(expression: string): Promise<unknown>;
	close(): void;
}

/** The tab whose address contains `urlPart`. Polls the tab list until that tab is open. */
async function findTab(rdp: RdpConnection, urlPart: string): Promise<{ actor: string; browsingContextID: number }> {
	return waitFor(async () => {
		rdp.send({ to: "root", type: "listTabs" });
		const listing = await rdp.take((packet) => Array.isArray(packet.tabs), "the tab list");
		return listing.tabs.find((tab: any) => tab.url?.includes(urlPart)) ?? null;
	}, `a tab with ${urlPart}`);
}

const PNG_DATA_URL_PREFIX = "data:image/png;base64,";

/** A PNG of one tab, taken by the screenshot actor of the root. Works where BiDi needs system access. */
export async function captureTabPng(debuggerPort: number, browsingContextID: number): Promise<Buffer> {
	const rdp = await connectRdp(debuggerPort);
	try {
		rdp.send({ to: "root", type: "getRoot" });
		const root = await rdp.take((packet) => packet.screenshotActor !== undefined, "the root actor");
		rdp.send({ to: root.screenshotActor, type: "capture", args: { browsingContextID, fullpage: false } });
		const reply = await rdp.take((packet) => packet.from === root.screenshotActor, "the window screenshot");
		const data = reply.value?.data;
		if (typeof data !== "string") throw new Error(`The screenshot reply had no data: ${JSON.stringify(reply)}`);
		return Buffer.from(data.replace(PNG_DATA_URL_PREFIX, ""), "base64");
	} finally {
		rdp.close();
	}
}

/** The console actor of a tab. */
async function tabConsoleActor(rdp: RdpConnection, tabActor: string): Promise<string> {
	rdp.send({ to: tabActor, type: "getTarget" });
	const reply = await rdp.take((packet) => packet.from === tabActor, "the tab target");
	return reply.frame.consoleActor;
}

/**
 * Opens the console of the tab whose address contains `urlPart` and starts its page error and console
 * listeners. Every packet of that console goes to `onPacket`. Close it with `close`.
 */
export async function openTabConsole(
	debuggerPort: number,
	urlPart: string,
	onPacket: (packet: RdpPacket) => void,
): Promise<TabConsole> {
	const rdp = await connectRdp(debuggerPort, onPacket);
	const tab = await findTab(rdp, urlPart);
	const consoleActor = await tabConsoleActor(rdp, tab.actor);
	rdp.send({ to: consoleActor, type: "startListeners", listeners: ["PageError", "ConsoleAPI"] });
	await rdp.take(
		(packet) => packet.from === consoleActor && packet.startedListeners !== undefined,
		"the tab console listeners",
	);
	return {
		browsingContextID: tab.browsingContextID,
		async evaluate(expression: string) {
			const result = await evaluateAt(rdp, consoleActor, extensionScript(expression));
			return parseExtensionResult(await readText(rdp, result));
		},
		close() {
			rdp.close();
		},
	};
}

// ============================
// Evaluation
// ============================

/** Reads a string result, following a longString grip when the text is long. */
async function readText(rdp: RdpConnection, value: any): Promise<string> {
	if (typeof value === "string") return value;
	if (value?.type !== "longString") throw new Error("Extension script returned no text");
	rdp.send({ to: value.actor, type: "substring", start: 0, end: value.length });
	const reply = await rdp.take((packet) => packet.from === value.actor, "the long string");
	return reply.substring;
}

/** Runs an expression in the console of the add-on and returns the value of its result. */
async function evaluateAt(rdp: RdpConnection, consoleActor: string, text: string): Promise<any> {
	rdp.send({ to: consoleActor, type: "evaluateJSAsync", text, disableBreaks: true, mapped: { await: true } });
	const ack = await rdp.take(
		(packet) => packet.from === consoleActor && packet.resultID !== undefined && packet.type === undefined,
		"the evaluation reply",
	);
	const result = await rdp.take(
		(packet) => packet.type === "evaluationResult" && packet.resultID === ack.resultID,
		"the evaluation result",
	);
	if (result.hasException) throw new Error(`Extension script failed: ${result.exceptionMessage}`);
	return result.result;
}

// ============================
// Main logic
// ============================

/**
 * Runs `expression` in the background page of the add-on named `addonName` (its manifest name) and
 * returns its JSON value. Opens its own connection to the debugger on `debuggerPort` and closes it.
 */
export async function evaluateInExtension(
	debuggerPort: number,
	addonName: string,
	expression: string,
): Promise<unknown> {
	const rdp = await connectRdp(debuggerPort);
	try {
		const addon = await findAddon(rdp, addonName);
		const consoleActor = await findBackgroundConsole(rdp, addon);
		const result = await evaluateAt(rdp, consoleActor, extensionScript(expression));
		return parseExtensionResult(await readText(rdp, result));
	} finally {
		rdp.close();
	}
}
