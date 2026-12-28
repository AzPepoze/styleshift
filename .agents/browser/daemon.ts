/// <reference types="bun" />
import path from "path";
import { type Driver } from "./driver";
import { type BrowserName, freePort } from "./launch";
import { SESSION_IDLE_MS, removeSession, writeSession } from "./session";
import { type OpenedBrowser, closeBrowser, openBrowser, projectIdOf, startPageServer } from "./runner";
import { ENGINE_TOKEN, isErrorLine } from "./scenarios";
import { OUT_DIR } from "./launch";
import { mkdirSync } from "fs";

// ============================
// Config
// ============================

const CLICK_SCRIPT = (selector: string) =>
	`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error("No element " + ${JSON.stringify(selector)}); el.click(); return true; })()`;

// ============================
// Types
// ============================

interface DaemonArgs {
	browser: BrowserName;
	project: string;
}

interface Command {
	op: string;
	args: Record<string, string>;
}

// ============================
// Arguments
// ============================

function parseDaemonArgs(argv: string[]): DaemonArgs {
	const browser = argv[argv.indexOf("--browser") + 1] as BrowserName;
	const project = path.resolve(argv[argv.indexOf("--project") + 1]);
	return { browser, project };
}

// ============================
// Commands
// ============================

function jsonReply(body: unknown): Response {
	return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
}

/** Runs one command on the open browser and returns its value. Throws on failure. */
async function runCommand(
	state: { opened: OpenedBrowser; pageUrl: string; browser: BrowserName; prefix: string },
	command: Command,
): Promise<unknown> {
	const d: Driver = state.opened.driver;
	const { args } = command;
	const scoped = (expression: string) => expression.replaceAll(ENGINE_TOKEN, state.prefix);
	switch (command.op) {
		case "goto":
			await d.goto(args.url);
			return args.url;
		case "page":
			await d.goto(state.pageUrl);
			return state.pageUrl;
		case "eval":
			return d.evaluate(scoped(args.js));
		case "ext-eval":
			return d.extensionEvaluate(args.js);
		case "click":
			return d.evaluate(scoped(CLICK_SCRIPT(args.selector)));
		case "key":
			await d.key(args.name);
			return true;
		case "reload":
			await d.reload();
			return true;
		case "shot": {
			mkdirSync(OUT_DIR, { recursive: true });
			const file = path.join(OUT_DIR, `${state.browser}-${args.name}.png`);
			await d.screenshot(file);
			return file;
		}
		case "logs": {
			const lines = d.consoleLines();
			return args.errors === "true" ? lines.filter(isErrorLine) : lines;
		}
		default:
			throw new Error(`Unknown command "${command.op}"`);
	}
}

// ============================
// Main logic
// ============================

async function serve(args: DaemonArgs): Promise<void> {
	const page = startPageServer();
	const buildDir = path.join(args.project, "out", args.browser);
	const opened = await openBrowser(args.browser, [buildDir]);
	await opened.driver.goto(page.url);
	const commandPort = freePort();
	const prefix = `${await projectIdOf(args.project)}-`;
	const state = { opened, pageUrl: page.url, browser: args.browser, prefix };

	let idleTimer: ReturnType<typeof setTimeout>;
	const shutdown = async () => {
		clearTimeout(idleTimer);
		await closeBrowser(opened);
		page.stop();
		removeSession(args.browser);
		process.exit(0);
	};
	const resetIdle = () => {
		clearTimeout(idleTimer);
		idleTimer = setTimeout(shutdown, SESSION_IDLE_MS);
	};

	Bun.serve({
		hostname: "127.0.0.1",
		port: commandPort,
		async fetch(request) {
			resetIdle();
			const command = (await request.json()) as Command;
			if (command.op === "stop") {
				setTimeout(shutdown, 10);
				return jsonReply({ ok: true, value: true });
			}
			try {
				return jsonReply({ ok: true, value: await runCommand(state, command) });
			} catch (error) {
				return jsonReply({ ok: false, error: String((error as Error).message ?? error) });
			}
		},
	});
	process.on("SIGTERM", shutdown);
	process.on("SIGINT", shutdown);
	writeSession({
		browser: args.browser,
		project: args.project,
		daemonPid: process.pid,
		commandPort,
		browserPort: opened.browserPort,
		pageUrl: page.url,
		profile: opened.profile,
	});
	resetIdle();
}

serve(parseDaemonArgs(process.argv.slice(2))).catch((error) => {
	console.error(error);
	process.exit(1);
});
