/// <reference types="bun" />
import { readFileSync } from "fs";
import { evaluateInExtension } from "./firefox-rdp";
import { portProcessIds, waitFor } from "./launch";

// ============================
// Config
// ============================

const CALL_TIMEOUT_MS = 15000;
const CHROMIUM_EXTENSION_PREFIX = "chrome-extension://";
const CHROME_KEYS: Record<string, { key: string; code: string; keyCode: number }> = {
	Escape: { key: "Escape", code: "Escape", keyCode: 27 },
	Enter: { key: "Enter", code: "Enter", keyCode: 13 },
	Tab: { key: "Tab", code: "Tab", keyCode: 9 },
	ArrowDown: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
	ArrowUp: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
};
/** WebDriver BiDi key codepoints (the private-use values the spec defines). */
const BIDI_KEYS: Record<string, string> = {
	Escape: "\uE00C",
	Enter: "\uE007",
	Tab: "\uE004",
	ArrowDown: "\uE015",
	ArrowUp: "\uE013",
};

// ============================
// Types
// ============================

/** One console message, page error or log entry. `target` names the page or extension it came from. */
export interface ConsoleLine {
	time: number;
	target: string;
	level: string;
	text: string;
}

/** What a scenario can do in one browser. Chromium and Firefox both implement it. */
export interface Driver {
	browser: "chromium" | "firefox";
	goto(url: string): Promise<void>;
	reload(): Promise<void>;
	evaluate<T>(expression: string): Promise<T>;
	/** Types text into the focused element as real input (a CodeMirror editor takes it). */
	type(text: string): Promise<void>;
	key(name: string): Promise<void>;
	screenshot(file: string): Promise<void>;
	/** Runs `open` (a click that opens a file dialog) and answers that dialog with these files. */
	setFiles(open: () => Promise<void>, files: string[]): Promise<void>;
	/** Runs an expression in the background page of the extension with this manifest name (the first extension when omitted). */
	extensionEvaluate<T>(expression: string, extensionName?: string): Promise<T>;
	consoleLines(): ConsoleLine[];
	/** Moves the driver to the tab whose address contains `urlPart`. Later calls run in that tab. */
	switchToTab(urlPart: string): Promise<void>;
	/** Stops the extension's background worker until something wakes it. Only where the harness can stop it (Chromium). */
	stopBackground?(): Promise<void>;
	close(): Promise<void>;
}

type Pending = (message: any) => void;
type CdpSend = (method: string, params?: Record<string, unknown>) => Promise<any>;

// ============================
// Shared helpers
// ============================

/** Opens a socket and resolves once it is open. Rejects when the socket fails first. */
function openSocket(url: string): Promise<WebSocket> {
	return new Promise<WebSocket>((resolve, reject) => {
		const ws = new WebSocket(url);
		ws.onopen = () => resolve(ws);
		ws.onerror = () => reject(new Error(`Could not open ${url}`));
	});
}

/** Waits for a reply with the same id, or rejects after the call timeout. */
function callWithTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
	const timer = new Promise<never>((_, reject) =>
		setTimeout(() => reject(new Error(`Timed out: ${label}`)), CALL_TIMEOUT_MS),
	);
	return Promise.race([promise, timer]);
}

/** The waiters of one connection: the next event with a method resolves its waiter, once. */
type EventWaiters = Map<string, (params: any) => void>;

function resolveEventWaiter(waiters: EventWaiters, message: any): void {
	const resolve = waiters.get(message.method);
	if (!resolve) return;
	waiters.delete(message.method);
	resolve(message.params);
}

/** Waits for the next event with this method, or rejects after the call timeout. */
function waitForEvent(waiters: EventWaiters, method: string): Promise<any> {
	return callWithTimeout(new Promise<any>((resolve) => waiters.set(method, resolve)), method);
}

// ============================
// Chromium
// ============================

interface DevToolsTarget {
	id: string;
	type: string;
	url: string;
	webSocketDebuggerUrl?: string;
}

async function listTargets(port: number): Promise<DevToolsTarget[]> {
	return (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
}

/** Runs one expression in a DevTools target over its own socket and returns the value. */
export async function evaluateInTarget<T>(wsUrl: string, expression: string): Promise<T> {
	const ws = await openSocket(wsUrl);
	try {
		const reply = new Promise<any>((resolve) => {
			ws.onmessage = (event) => {
				const message = JSON.parse(String(event.data));
				if (message.id === 1) resolve(message);
			};
		});
		ws.send(
			JSON.stringify({
				id: 1,
				method: "Runtime.evaluate",
				params: { expression, returnByValue: true, awaitPromise: true },
			}),
		);
		const message = await callWithTimeout(reply, "extension evaluate");
		const failure = message.result?.exceptionDetails;
		if (failure) throw new Error(`Extension script failed: ${failure.exception?.description ?? failure.text}`);
		return message.result?.result?.value as T;
	} finally {
		ws.close();
	}
}

/** Finds the background worker of the extension with this manifest name. */
async function findChromiumWorker(port: number, extensionName: string): Promise<string> {
	const workers = (await listTargets(port)).filter(
		(target) => target.type === "service_worker" && target.url.startsWith(CHROMIUM_EXTENSION_PREFIX),
	);
	for (const worker of workers) {
		const name = await evaluateInTarget<string>(
			worker.webSocketDebuggerUrl!,
			"chrome.runtime.getManifest().name",
		).catch(() => null);
		if (name === extensionName) return worker.webSocketDebuggerUrl!;
	}
	throw new Error(`No background worker for "${extensionName}" yet`);
}

/** True once the background worker of the extension with this manifest name is no longer running. */
async function chromiumWorkerStopped(port: number, extensionName: string): Promise<boolean> {
	return findChromiumWorker(port, extensionName).then(
		() => false,
		() => true,
	);
}

/** Execution contexts by id, with the world name. The content script of an extension runs in a world named after it. */
type ContextMap = Map<number, string>;

/**
 * Chromium stops an idle service worker after about 30 seconds. A content script message starts it again,
 * so the extension's content script world sends one, then the worker is found and used.
 */
async function wakeWorker(send: CdpSend, contexts: ContextMap, extensionName: string): Promise<void> {
	const contextId = [...contexts].find(([, name]) => name === extensionName)?.[0];
	if (contextId === undefined) throw new Error(`No content script world of "${extensionName}" on this page`);
	await send("Runtime.evaluate", {
		expression: `chrome.runtime.sendMessage({ Command: "getCommands" }).catch(() => null), true`,
		contextId,
	});
}

/** Maps a CDP Runtime or Log event to a console line. Returns null for other events. */
function consoleFromCdp(method: string, params: any, target: string): ConsoleLine | null {
	if (method === "Runtime.consoleAPICalled") {
		const args: any[] = params.args ?? [];
		const text = args
			.map((arg) => (typeof arg.value === "string" ? arg.value : JSON.stringify(arg.value ?? arg.description ?? "")))
			.join(" ");
		return { time: params.timestamp ?? Date.now(), target, level: params.type, text };
	}
	if (method === "Runtime.exceptionThrown") {
		const details = params.exceptionDetails ?? {};
		return {
			time: params.timestamp ?? Date.now(),
			target,
			level: "exception",
			text: details.exception?.description ?? details.text ?? "",
		};
	}
	if (method === "Log.entryAdded") {
		const entry = params.entry ?? {};
		return { time: entry.timestamp ?? Date.now(), target, level: entry.level ?? "info", text: entry.text ?? "" };
	}
	return null;
}

/** One attached page: its request sender and the contexts it has. */
interface ChromiumPage {
	send: CdpSend;
	contexts: ContextMap;
	eventWaiters: EventWaiters;
	close(): void;
}

/** Opens a socket to one page and turns on the domains the driver uses. Console lines of every page go to `lines`. */
async function attachChromiumPage(wsUrl: string, lines: ConsoleLine[]): Promise<ChromiumPage> {
	const ws = await openSocket(wsUrl);
	const contexts: ContextMap = new Map();
	const eventWaiters: EventWaiters = new Map();
	const pending = new Map<number, Pending>();
	let nextId = 0;
	ws.onmessage = (event) => {
		const message = JSON.parse(String(event.data));
		if (message.id && pending.has(message.id)) pending.get(message.id)!(message);
		if (message.method) resolveEventWaiter(eventWaiters, message);
		if (message.method === "Runtime.executionContextCreated") {
			contexts.set(message.params.context.id, message.params.context.name);
		}
		if (message.method === "Runtime.executionContextDestroyed") contexts.delete(message.params.executionContextId);
		const line = message.method ? consoleFromCdp(message.method, message.params, "page") : null;
		if (line) lines.push(line);
	};
	const send: CdpSend = (method: string, params: Record<string, unknown> = {}) => {
		const id = ++nextId;
		const reply = new Promise<any>((resolve) => pending.set(id, (message) => resolve(message.result ?? message)));
		ws.send(JSON.stringify({ id, method, params }));
		return callWithTimeout(reply, method);
	};

	await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
	for (const domain of ["Page", "Runtime", "Log"]) await send(`${domain}.enable`);
	return { send, contexts, eventWaiters, close: () => ws.close() };
}

export async function connectChromium(port: number, extensionName: string | null): Promise<Driver> {
	const pages = (await listTargets(port)).filter((target) => target.type === "page");
	const created =
		pages[0] ?? (await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json());
	const lines: ConsoleLine[] = [];
	let page = await attachChromiumPage(created.webSocketDebuggerUrl, lines);

	const waitLoaded = () =>
		waitFor(async () => (await driver.evaluate<string>("document.readyState")) === "complete", "the page to load");

	const driver: Driver = {
		browser: "chromium",
		async goto(url) {
			await page.send("Page.navigate", { url });
			await waitLoaded();
		},
		async reload() {
			await page.send("Page.reload");
			await waitLoaded();
		},
		async evaluate<T>(expression: string) {
			const result = await page.send("Runtime.evaluate", {
				expression,
				returnByValue: true,
				awaitPromise: true,
				userGesture: true,
			});
			if (result.exceptionDetails) throw new Error(`Page script failed: ${result.exceptionDetails.text}`);
			return result.result?.value as T;
		},
		async type(text) {
			await page.send("Input.insertText", { text });
		},
		async key(name) {
			const keyInfo = CHROME_KEYS[name] ?? { key: name, code: name, keyCode: name.charCodeAt(0) };
			await page.send("Input.dispatchKeyEvent", {
				type: "keyDown",
				windowsVirtualKeyCode: keyInfo.keyCode,
				...keyInfo,
			});
			await page.send("Input.dispatchKeyEvent", { type: "keyUp", windowsVirtualKeyCode: keyInfo.keyCode, ...keyInfo });
		},
		async screenshot(file) {
			const shot = await page.send("Page.captureScreenshot", { format: "png" });
			await Bun.write(file, Buffer.from(shot.data, "base64"));
		},
		async extensionEvaluate<T>(expression: string, name = extensionName) {
			if (!name) throw new Error("This browser has no extension loaded");
			await wakeWorker(page.send, page.contexts, name);
			const wsUrl = await waitFor(
				() => findChromiumWorker(port, name).catch(() => null),
				"the extension background worker",
			);
			return evaluateInTarget<T>(wsUrl, expression);
		},
		consoleLines() {
			return [...lines];
		},
		async switchToTab(urlPart) {
			const target = await waitFor(
				async () =>
					(await listTargets(port)).find((entry) => entry.type === "page" && entry.url.includes(urlPart)) ?? null,
				`a tab with ${urlPart}`,
			);
			page.close();
			page = await attachChromiumPage(target.webSocketDebuggerUrl!, lines);
			// A hidden tab draws no frames, so windows and animations in it would never start.
			await page.send("Page.bringToFront");
			await waitLoaded();
		},
		async stopBackground() {
			if (!extensionName) throw new Error("This browser has no extension loaded");
			const name = extensionName;
			await page.send("ServiceWorker.enable");
			await page.send("ServiceWorker.stopAllWorkers");
			await waitFor(() => chromiumWorkerStopped(port, name), `the background of ${name} to stop`);
		},
		async setFiles(open, files) {
			await page.send("Page.setInterceptFileChooserDialog", { enabled: true });
			try {
				const chooser = waitForEvent(page.eventWaiters, "Page.fileChooserOpened");
				await open();
				const { backendNodeId } = await chooser;
				await page.send("DOM.setFileInputFiles", { files, backendNodeId });
			} finally {
				await page.send("Page.setInterceptFileChooserDialog", { enabled: false });
			}
		},
		async close() {
			page.close();
		},
	};
	await waitLoaded();
	return driver;
}

// ============================
// Firefox
// ============================

/** Unwraps a WebDriver BiDi remote value into a plain JS value. */
function unwrapValue(value: any): any {
	if (!value || value.type === "undefined") return undefined;
	if (value.type === "null") return null;
	if (value.type === "array") return (value.value ?? []).map(unwrapValue);
	if (value.type === "object") {
		const result: Record<string, any> = {};
		for (const [key, entry] of value.value ?? []) result[key] = unwrapValue(entry);
		return result;
	}
	return value.value;
}

/** The Remote Debugging Protocol port of the Firefox that web-ext started on `browserPort`. */
function findDebuggerPort(browserPort: number): number {
	for (const pid of portProcessIds(browserPort)) {
		const parts = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0");
		const flagAt = parts.indexOf("-start-debugger-server");
		if (flagAt !== -1) return Number(parts[flagAt + 1]);
	}
	throw new Error(`Could not find the Firefox debugger port of the browser on port ${browserPort}`);
}

/** The BiDi tab entry whose address contains `urlPart`, or null. */
function findContext(tree: any, urlPart: string): any {
	return tree.contexts.find((entry: any) => entry.url.includes(urlPart)) ?? null;
}

/** Connects to Firefox. `installDirs` are extra extension folders installed over BiDi (web-ext loads the first one). */
export async function connectFirefox(
	port: number,
	extensionName: string | null,
	installDirs: string[],
): Promise<Driver> {
	const ws = await openSocket(`ws://127.0.0.1:${port}/session`);
	const lines: ConsoleLine[] = [];
	const pending = new Map<number, Pending>();
	let nextId = 0;
	let context = "";
	const eventWaiters: EventWaiters = new Map();
	ws.onmessage = (event) => {
		const message = JSON.parse(String(event.data));
		if (message.id && pending.has(message.id)) pending.get(message.id)!(message);
		if (message.type === "event") resolveEventWaiter(eventWaiters, message);
		if (message.type === "event" && message.method === "log.entryAdded") {
			const params = message.params;
			lines.push({
				time: params.timestamp ?? Date.now(),
				target: "page",
				level: params.level ?? "info",
				text: params.text ?? "",
			});
		}
	};
	const send = (method: string, params: Record<string, unknown> = {}) => {
		const id = ++nextId;
		const reply = new Promise<any>((resolve, reject) =>
			pending.set(id, (message) => {
				if (message.type === "error") reject(new Error(`${method}: ${message.error} ${message.message}`));
				else resolve(message.result);
			}),
		);
		ws.send(JSON.stringify({ id, method, params }));
		return callWithTimeout(reply, method);
	};

	await send("session.new", { capabilities: {} });
	const tree = await send("browsingContext.getTree", {});
	context = tree.contexts[0].context;
	await send("session.subscribe", { events: ["log.entryAdded"], contexts: [context] });
	await send("browsingContext.setViewport", { context, viewport: { width: 1920, height: 1080 } });
	for (const dir of installDirs) await send("webExtension.install", { extensionData: { type: "path", path: dir } });

	const driver: Driver = {
		browser: "firefox",
		async goto(url) {
			await send("browsingContext.navigate", { context, url, wait: "complete" });
		},
		async reload() {
			await send("browsingContext.reload", { context, wait: "complete" });
		},
		async evaluate<T>(expression: string) {
			const result = await send("script.evaluate", {
				expression,
				target: { context },
				awaitPromise: true,
				resultOwnership: "none",
				userActivation: true,
			});
			if (result.type === "exception") throw new Error(`Page script failed: ${result.exceptionDetails?.text}`);
			return unwrapValue(result.result) as T;
		},
		async type(text) {
			const actions = [...text].flatMap((char) => [
				{ type: "keyDown", value: char },
				{ type: "keyUp", value: char },
			]);
			await send("input.performActions", { context, actions: [{ type: "key", id: "keyboard", actions }] });
		},
		async key(name) {
			const value = BIDI_KEYS[name] ?? name;
			const actions = [
				{
					type: "key",
					id: "keyboard",
					actions: [
						{ type: "keyDown", value },
						{ type: "keyUp", value },
					],
				},
			];
			await send("input.performActions", { context, actions });
		},
		async screenshot(file) {
			const shot = await send("browsingContext.captureScreenshot", { context });
			await Bun.write(file, Buffer.from(shot.data, "base64"));
		},
		async extensionEvaluate<T>(expression: string, name = extensionName) {
			if (!name) throw new Error("This browser has no extension loaded");
			return (await evaluateInExtension(findDebuggerPort(port), name, expression)) as T;
		},
		consoleLines() {
			return [...lines];
		},
		async setFiles(open, files) {
			await send("session.subscribe", { events: ["input.fileDialogOpened"], contexts: [context] });
			const dialog = waitForEvent(eventWaiters, "input.fileDialogOpened");
			await open();
			const { element } = await dialog;
			await send("input.setFiles", { context, element: { sharedId: element.sharedId }, files });
		},
		async switchToTab(urlPart) {
			const entry = await waitFor(
				async () => findContext(await send("browsingContext.getTree", {}), urlPart),
				`a tab with ${urlPart}`,
			);
			context = entry.context;
			// A background tab draws few or no frames. Firefox refuses to activate extension pages this way.
			if (!entry.url.startsWith("moz-extension:")) await send("browsingContext.activate", { context });
		},
		async close() {
			await send("session.end", {}).catch(() => {});
			ws.close();
		},
	};
	return driver;
}
