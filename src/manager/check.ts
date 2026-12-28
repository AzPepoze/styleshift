import * as acorn from "acorn";
import type { PackData, StyleShiftPack } from "../api/pack";
import type { Finding } from "./types";

// ============================
// Config
// ============================

const PARSE_OPTIONS = { ecmaVersion: "latest", sourceType: "script", locations: true } as const;
const ALL_URLS = "<all_urls>";
const EXCERPT_LENGTH = 160;
const LONG_AVERAGE_LINE = 300;
const LONG_LINE = 5000;
const HIDDEN_MIN_LENGTH = 1000;
const BASE64_SHARE = 0.9;
const ESCAPE_SHARE = 0.5;
const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/;
const LINE_BREAKS = /\r\n|[\n\r\u2028\u2029]/g;
const BASE64_CHARACTER = /[A-Za-z0-9+/=]/g;
const ESCAPE_SEQUENCE = /\\x[0-9a-fA-F]{2}|\\u[0-9a-fA-F]{4}/g;
const PASSWORD_FIELD = /\btype\s*=\s*['"]?password\b/i;
const REMOTE_URL = /^(?:https?:)?\/\//i;
const CSS_REMOTE_URL = /(?:url\(|@import\s+(?:url\()?)\s*['"]?\s*(?:https?:)?\/\//i;
const MATCH_PARTS = /^(\*|[a-z]+):\/\/([^/]*)(\/.*)$/;
const CSS_FIELD_KEYS = ["constantCss", "enableCss", "disableCss"];
const ELEMENT_URL_NAMES = ["src", "href"];
const KEY_EVENTS = ["keydown", "keyup", "keypress", "input"];
const KEY_PROPERTIES = ["onkeydown", "onkeyup", "onkeypress", "oninput"];
const EQUALITY_OPERATORS = ["===", "==", "!==", "!="];
const TIMER_CALLS = ["setTimeout", "setInterval"];
const RUN_TEXT_CALLS = ["eval", "Function", ...TIMER_CALLS];
const CALLABLE_GLOBALS = ["Function", ...TIMER_CALLS, "atob"];
const NON_REFERENCE_PARENTS = ["Property", "MethodDefinition", "PropertyDefinition"];
const LABEL_PARENTS = ["LabeledStatement", "BreakStatement", "ContinueStatement"];

const RULES = {
	network: {
		severity: "warning",
		message: "The pack can send data to other servers over the network.",
	},
	"run-text": {
		severity: "danger",
		message: "The pack can run text as code.",
	},
	cookies: {
		severity: "danger",
		message: "The pack can read or change cookies.",
	},
	"page-storage": {
		severity: "warning",
		message: "The pack can read or change data that the site keeps in your browser.",
	},
	passwords: {
		severity: "danger",
		message: "The pack looks for password fields on the page.",
	},
	keys: {
		severity: "warning",
		message: "The pack can watch what you type on the page.",
	},
	"hidden-code": {
		severity: "danger",
		message: "The pack hides code inside an encoded text string.",
	},
	"hard-to-read": {
		severity: "warning",
		message: "The code is written in a way that is hard to read.",
	},
	indirect: {
		severity: "warning",
		message: "The pack reads page properties by a name it builds while it runs.",
	},
	"css-url": {
		severity: "warning",
		message: "The styles load a file from another server.",
	},
	"all-sites": {
		severity: "info",
		message: "The pack can run on every website.",
	},
	"does-not-parse": {
		severity: "danger",
		message: "The code can't be read, so what it does can't be checked.",
	},
} as const;

// ============================
// Types
// ============================

export type MatchParts = { scheme: string; host: string; path: string };

type RuleId = keyof typeof RULES;
type Host = "window" | "document" | "navigator";
type Ref = { host: Host; name: string | undefined };
type Location = { line: number; excerpt: string };
type Node = { type: string; start: number; end: number; loc: { start: { line: number } }; [key: string]: any };
type Pair = [string, Node];
type Scope = {
	code: string;
	lines: string[];
	propertyKeys: Set<Node>;
	hostAliases: Map<string, Host>;
	atobNames: Set<string>;
};
type RefRule = { host: Host; names: string[]; rule: RuleId };
type NodeRule = (node: Node, scope: Scope) => RuleId[];

// ============================
// Helpers
// ============================

const HOST_PROPERTIES: Record<string, Host> = {
	window: "window",
	self: "window",
	globalThis: "window",
	document: "document",
	navigator: "navigator",
};

const REF_RULES: RefRule[] = [
	{ host: "window", names: ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts"], rule: "network" },
	{ host: "navigator", names: ["sendBeacon"], rule: "network" },
	{ host: "window", names: ["eval"], rule: "run-text" },
	{ host: "document", names: ["cookie"], rule: "cookies" },
	{ host: "window", names: ["cookieStore"], rule: "cookies" },
	{ host: "window", names: ["localStorage", "sessionStorage", "indexedDB"], rule: "page-storage" },
];

const WINDOW_IDENTIFIERS = new Set([
	...REF_RULES.filter((rule) => rule.host === "window").flatMap((rule) => rule.names),
	...CALLABLE_GLOBALS,
]);

function finding(rule: RuleId, where: Finding["where"], location?: Location): Finding {
	const info = RULES[rule];
	return { rule, severity: info.severity, message: info.message, where, ...location };
}

function locationAt(line: number, lines: string[]): Location {
	return { line, excerpt: (lines[line - 1] ?? "").slice(0, EXCERPT_LENGTH) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function staticString(node: Node): string | undefined {
	if (node.type === "Literal" && typeof node.value === "string") return node.value;
	if (node.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked;
	return undefined;
}

/** The name a member expression reads, when it is known before the code runs. */
function staticName(member: Node): string | undefined {
	if (!member.computed) return member.property.name;
	return staticString(member.property);
}

function childNodes(node: Node): Node[] {
	const children: Node[] = [];
	for (const key of Object.keys(node)) {
		if (key === "loc") continue;
		const value = node[key];
		if (Array.isArray(value)) children.push(...value.filter(isNode));
		else if (isNode(value)) children.push(value);
	}
	return children;
}

function isNode(value: unknown): value is Node {
	return isRecord(value) && typeof value.type === "string";
}

function collectNodes(root: Node): Node[] {
	const nodes: Node[] = [];
	const pending = [root];
	while (pending.length > 0) {
		const node = pending.pop() as Node;
		nodes.push(node);
		pending.push(...childNodes(node));
	}
	return nodes;
}

function someNode(node: Node, predicate: (candidate: Node) => boolean): boolean {
	if (predicate(node)) return true;
	return childNodes(node).some((child) => someNode(child, predicate));
}

/** Names that are property names or labels, not references to a variable or a global. */
function nonReferenceChildren(node: Node): Node[] {
	if (node.type === "MemberExpression" && !node.computed) return [node.property];
	if (NON_REFERENCE_PARENTS.includes(node.type) && !node.computed) return [node.key];
	if (LABEL_PARENTS.includes(node.type) && node.label) return [node.label];
	return [];
}

function collectPropertyKeys(nodes: Node[]): Set<Node> {
	return new Set(nodes.flatMap(nonReferenceChildren));
}

/** Pairs of a name and the value stored in it: a declaration with an init, or a plain assignment to a name. */
function assignedPairs(node: Node): Pair[] {
	if (node.type === "VariableDeclarator" && node.id.type === "Identifier" && node.init) {
		return [[node.id.name, node.init]];
	}
	if (node.type === "AssignmentExpression" && node.operator === "=" && node.left.type === "Identifier") {
		return [[node.left.name, node.right]];
	}
	return [];
}

function identifierHost(name: string, scope: Scope): Host | undefined {
	if (Object.hasOwn(HOST_PROPERTIES, name)) return HOST_PROPERTIES[name];
	return scope.hostAliases.get(name);
}

/** The page object a node stands for: window, document or navigator, including names that hold one. */
function hostOf(node: Node, scope: Scope): Host | undefined {
	if (node.type === "Identifier") return identifierHost(node.name, scope);
	if (node.type !== "MemberExpression") return undefined;
	const name = staticName(node);
	if (name === undefined || hostOf(node.object, scope) !== "window") return undefined;
	return Object.hasOwn(HOST_PROPERTIES, name) ? HOST_PROPERTIES[name] : undefined;
}

function refOf(node: Node, scope: Scope): Ref | undefined {
	if (node.type === "Identifier") {
		if (scope.propertyKeys.has(node) || !WINDOW_IDENTIFIERS.has(node.name)) return undefined;
		return { host: "window", name: node.name };
	}
	if (node.type !== "MemberExpression") return undefined;
	const host = hostOf(node.object, scope);
	return host === undefined ? undefined : { host, name: staticName(node) };
}

function isRef(node: Node, scope: Scope, host: Host, name: string): boolean {
	const ref = refOf(node, scope);
	return ref !== undefined && ref.host === host && ref.name === name;
}

function isPageHost(host: Host | undefined): boolean {
	return host === "window" || host === "document";
}

function isAtobCall(node: Node, scope: Scope): boolean {
	return node.type === "CallExpression" && isRef(node.callee, scope, "window", "atob");
}

function isStringExpression(node: Node | undefined): boolean {
	if (node === undefined) return false;
	if (staticString(node) !== undefined) return true;
	return (
		node.type === "BinaryExpression" &&
		node.operator === "+" &&
		(isStringExpression(node.left) || isStringExpression(node.right))
	);
}

function collectHostAliases(nodes: Node[], scope: Scope) {
	const pairs = nodes.flatMap(assignedPairs);
	let added = true;
	while (added) {
		added = false;
		for (const [name, value] of pairs) {
			const host = hostOf(value, scope);
			if (host !== undefined && !scope.hostAliases.has(name)) {
				scope.hostAliases.set(name, host);
				added = true;
			}
		}
	}
}

function collectAtobNames(nodes: Node[], scope: Scope) {
	for (const [name, value] of nodes.flatMap(assignedPairs)) {
		if (isAtobCall(value, scope)) scope.atobNames.add(name);
	}
}

function buildScope(nodes: Node[], code: string, lines: string[]): Scope {
	const scope: Scope = {
		code,
		lines,
		propertyKeys: collectPropertyKeys(nodes),
		hostAliases: new Map(),
		atobNames: new Set(),
	};
	collectHostAliases(nodes, scope);
	collectAtobNames(nodes, scope);
	return scope;
}

// ============================
// Main logic
// ============================

/** A reference to a window, document or navigator name that a rule lists, such as fetch or document.cookie. */
const referenceRules: NodeRule = (node, scope) => {
	if (node.type !== "Identifier" && node.type !== "MemberExpression") return [];
	const ref = refOf(node, scope);
	if (ref === undefined || ref.name === undefined) return [];
	const name = ref.name;
	return REF_RULES.filter((rule) => rule.host === ref.host && rule.names.includes(name)).map((rule) => rule.rule);
};

/** A page property read with a name that is only known while the code runs, such as window[name]. */
const indirectRules: NodeRule = (node, scope) => {
	if (node.type !== "MemberExpression" || !node.computed) return [];
	const literalKey = node.property.type === "Literal" || staticName(node) !== undefined;
	if (literalKey) return [];
	return isPageHost(hostOf(node.object, scope)) ? ["indirect"] : [];
};

function isRunTextCall(node: Node, scope: Scope): boolean {
	return RUN_TEXT_CALLS.some((name) => isRef(node.callee, scope, "window", name));
}

function runsTextOnCall(node: Node, scope: Scope): boolean {
	if (isRef(node.callee, scope, "window", "Function")) return true;
	const timer = TIMER_CALLS.some((name) => isRef(node.callee, scope, "window", name));
	return timer && isStringExpression(node.arguments[0]);
}

function containsAtob(node: Node, scope: Scope): boolean {
	return someNode(
		node,
		(candidate) =>
			isAtobCall(candidate, scope) || (candidate.type === "Identifier" && scope.atobNames.has(candidate.name)),
	);
}

function isKeyListener(node: Node, scope: Scope): boolean {
	const callee = node.callee;
	if (callee.type !== "MemberExpression" || staticName(callee) !== "addEventListener") return false;
	if (!isPageHost(hostOf(callee.object, scope))) return false;
	return KEY_EVENTS.includes(staticString(node.arguments[0]) ?? "");
}

function isElementUrlCall(node: Node): boolean {
	const callee = node.callee;
	if (callee.type !== "MemberExpression" || staticName(callee) !== "setAttribute") return false;
	const attribute = staticString(node.arguments[0]) ?? "";
	const url = staticString(node.arguments[1]) ?? "";
	return ELEMENT_URL_NAMES.includes(attribute) && REMOTE_URL.test(url);
}

/** Calls: a function built from text, a timer given text, a key listener, and an attribute set to a remote URL. */
const callRules: NodeRule = (node, scope) => {
	if (node.type !== "CallExpression" && node.type !== "NewExpression") return [];
	const rules: RuleId[] = [];
	if (runsTextOnCall(node, scope)) rules.push("run-text");
	if (isRunTextCall(node, scope) && node.arguments.some((argument: Node) => containsAtob(argument, scope))) {
		rules.push("hidden-code");
	}
	if (isKeyListener(node, scope)) rules.push("keys");
	if (isElementUrlCall(node)) rules.push("network");
	return rules;
};

/** Assignments: an element src or href set to a remote URL, and a key handler property on window or document. */
const assignmentRules: NodeRule = (node, scope) => {
	if (node.type !== "AssignmentExpression" || node.left.type !== "MemberExpression") return [];
	const name = staticName(node.left);
	const rules: RuleId[] = [];
	const value = staticString(node.right) ?? "";
	if (name !== undefined && ELEMENT_URL_NAMES.includes(name) && REMOTE_URL.test(value)) rules.push("network");
	if (name !== undefined && KEY_PROPERTIES.includes(name) && isPageHost(hostOf(node.left.object, scope))) {
		rules.push("keys");
	}
	return rules;
};

/** import() of anything that is not a literal, or of a remote URL literal. */
const importRules: NodeRule = (node) => {
	if (node.type !== "ImportExpression") return [];
	const specifier = staticString(node.source);
	return specifier === undefined || REMOTE_URL.test(specifier) ? ["network"] : [];
};

/** The share of a text that is base64 letters, or of its raw source that is \x and \u escapes. */
function isHiddenText(text: string, raw: string): boolean {
	if (raw.length <= HIDDEN_MIN_LENGTH) return false;
	const base64Count = (text.match(BASE64_CHARACTER) ?? []).length;
	const escapeCount = (raw.match(ESCAPE_SEQUENCE) ?? []).reduce((total, escape) => total + escape.length, 0);
	return base64Count / text.length >= BASE64_SHARE || escapeCount / raw.length >= ESCAPE_SHARE;
}

/** Strings: a password field selector, and a long encoded string. */
const literalRules: NodeRule = (node, scope) => {
	const text = staticString(node);
	if (text === undefined) return [];
	const rules: RuleId[] = [];
	if (PASSWORD_FIELD.test(text)) rules.push("passwords");
	if (isHiddenText(text, scope.code.slice(node.start, node.end))) rules.push("hidden-code");
	return rules;
};

/** A comparison of a type property with "password", such as field.type === "password". */
const comparisonRules: NodeRule = (node) => {
	if (node.type !== "BinaryExpression" || !EQUALITY_OPERATORS.includes(node.operator)) return [];
	const typeAgainstPassword = (member: Node, other: Node) =>
		member.type === "MemberExpression" && staticName(member) === "type" && staticString(other) === "password";
	const matches = typeAgainstPassword(node.left, node.right) || typeAgainstPassword(node.right, node.left);
	return matches ? ["passwords"] : [];
};

const NODE_RULES: NodeRule[] = [
	referenceRules,
	indirectRules,
	callRules,
	assignmentRules,
	importRules,
	literalRules,
	comparisonRules,
];

function lineStarts(code: string): number[] {
	const breaks = Array.from(code.matchAll(LINE_BREAKS), (match) => (match.index ?? 0) + match[0].length);
	return [0, ...breaks];
}

function stringMask(code: string, nodes: Node[]): Uint8Array {
	const mask = new Uint8Array(code.length);
	for (const node of nodes) {
		if (node.type === "Literal" && typeof node.value === "string") mask.fill(1, node.start, node.end);
		if (node.type === "TemplateLiteral") mask.fill(1, node.start, node.end);
	}
	return mask;
}

function outsideStringCount(start: number, length: number, mask: Uint8Array): number {
	let count = 0;
	for (let offset = start; offset < start + length; offset += 1) {
		if (mask[offset] === 0) count += 1;
	}
	return count;
}

function longestLineIndex(lines: string[]): number {
	return lines.reduce((best, line, index) => (line.length > lines[best].length ? index : best), 0);
}

/** One finding when a line has more than 5000 characters outside strings, or the average line is over 300. */
function hardToReadFinding(code: string, nodes: Node[], lines: string[]): Finding | undefined {
	const starts = lineStarts(code);
	const mask = stringMask(code, nodes);
	const outside = lines.map((line, index) => outsideStringCount(starts[index], line.length, mask));
	const longIndex = outside.findIndex((count) => count > LONG_LINE);
	if (longIndex !== -1) return finding("hard-to-read", "code", locationAt(longIndex + 1, lines));
	const average = code.length / lines.length;
	if (average <= LONG_AVERAGE_LINE) return undefined;
	return finding("hard-to-read", "code", locationAt(longestLineIndex(lines) + 1, lines));
}

function scanCode(ast: Node, code: string, lines: string[]): Finding[] {
	const nodes = collectNodes(ast);
	const scope = buildScope(nodes, code, lines);
	const nodeFindings = nodes.flatMap((node) => {
		const ids = NODE_RULES.flatMap((rule) => rule(node, scope));
		return ids.map((id) => finding(id, "code", locationAt(node.loc.start.line, lines)));
	});
	const hardToRead = hardToReadFinding(code, nodes, lines);
	return hardToRead === undefined ? nodeFindings : [...nodeFindings, hardToRead];
}

function errorLine(error: unknown): number {
	const location = (error as { loc?: { line: number } }).loc;
	return location === undefined ? 1 : location.line;
}

function checkCode(code: string): Finding[] {
	const lines = code.split(LINE_BREAK);
	let ast: Node;
	try {
		ast = acorn.parse(code, PARSE_OPTIONS) as Node;
	} catch (error) {
		return [finding("does-not-parse", "code", locationAt(errorLine(error), lines))];
	}
	return scanCode(ast, code, lines);
}

function lineOfIndex(text: string, index: number): number {
	return text.slice(0, index).split(LINE_BREAK).length;
}

function checkCss(css: string): Finding[] {
	const match = CSS_REMOTE_URL.exec(css);
	if (match === null) return [];
	const lines = css.split(LINE_BREAK);
	return [finding("css-url", "css", locationAt(lineOfIndex(css, match.index), lines))];
}

/** Every CSS string in the data: the constantCss, enableCss and disableCss fields, at any depth. */
export function cssFieldsOf(value: unknown): string[] {
	if (Array.isArray(value)) return value.flatMap(cssFieldsOf);
	if (!isRecord(value)) return [];
	return Object.entries(value).flatMap(([key, child]) => {
		if (CSS_FIELD_KEYS.includes(key) && typeof child === "string") return [child];
		return cssFieldsOf(child);
	});
}

function checkDataCss(data: PackData): Finding[] {
	const remote = cssFieldsOf(data).some((css) => CSS_REMOTE_URL.test(css));
	return remote ? [finding("css-url", "data")] : [];
}

export function parseMatchPattern(pattern: string): MatchParts | undefined {
	const match = MATCH_PARTS.exec(pattern);
	if (match === null) return undefined;
	return { scheme: match[1], host: match[2], path: match[3] };
}

function isAllSites(pattern: string): boolean {
	if (pattern === ALL_URLS) return true;
	const parts = parseMatchPattern(pattern);
	return parts !== undefined && parts.host === "*";
}

function checkMatches(matches: string[]): Finding[] {
	return matches.some(isAllSites) ? [finding("all-sites", "code")] : [];
}

/** Every finding a pack's code, css, data and match patterns can give. */
export function checkPack(pack: StyleShiftPack): Finding[] {
	const findings: Finding[] = [];
	if (pack.code !== undefined) findings.push(...checkCode(pack.code));
	if (pack.css !== undefined) findings.push(...checkCss(pack.css));
	if (pack.data !== undefined) findings.push(...checkDataCss(pack.data));
	findings.push(...checkMatches(pack.matches));
	return findings;
}

/** Findings in after whose rule and place are not in before. Line numbers do not count. */
export function newFindings(before: Finding[], after: Finding[]): Finding[] {
	const known = new Set(before.map(findingKey));
	return after.filter((item) => !known.has(findingKey(item)));
}

function findingKey(item: Finding): string {
	return `${item.rule}\n${item.where}`;
}
