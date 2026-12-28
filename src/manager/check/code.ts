import * as acorn from "acorn";
import type { Finding } from "../types";
import { addressHosts, finding, isRecord, locationAt, LINE_BREAK, LINE_BREAKS } from "./shared";
import type { RuleId } from "./shared";

// ============================
// Config
// ============================

// acorn checks every name against its scope with indexOf, which is quadratic on a pack with ~100k top-level names.
class ParserWithoutRedeclarationScan extends acorn.Parser {
	declareName(): void {
		return;
	}
}

const PARSE_OPTIONS = { ecmaVersion: "latest", sourceType: "script", locations: true } as const;
const LONG_AVERAGE_LINE = 300;
const LONG_LINE = 5000;
const HIDDEN_MIN_LENGTH = 1000;
const BASE64_SHARE = 0.9;
const ESCAPE_SHARE = 0.5;
const BASE64_CHARACTER = /[A-Za-z0-9+/=]/g;
const ESCAPE_SEQUENCE = /\\x[0-9a-fA-F]{2}|\\u[0-9a-fA-F]{4}/g;
const PASSWORD_FIELD = /\btype\s*=\s*['"]?password\b/i;
const HTML_WITH_CODE = /<script[\s>]|<[a-z][^>]*\son[a-z]+\s*=/i;
const REMOTE_URL = /^(?:https?:)?\/\//i;
const ELEMENT_URL_NAMES = ["src", "href"];
const KEY_EVENTS = ["keydown", "keyup", "keypress", "input"];
const KEY_PROPERTIES = ["onkeydown", "onkeyup", "onkeypress", "oninput"];
const EQUALITY_OPERATORS = ["===", "==", "!==", "!="];
const TIMER_CALLS = ["setTimeout", "setInterval"];
const RUN_TEXT_CALLS = ["eval", "Function", ...TIMER_CALLS];
const WORKER_CALLS = ["Worker", "SharedWorker"];
const CALLABLE_GLOBALS = ["Function", ...TIMER_CALLS, "atob", ...WORKER_CALLS];
const NON_REFERENCE_PARENTS = ["Property", "MethodDefinition", "PropertyDefinition"];
const LABEL_PARENTS = ["LabeledStatement", "BreakStatement", "ContinueStatement"];
const FUNCTION_TYPES = ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"];
const LITERAL_TYPES = ["Literal", "TemplateLiteral", "BinaryExpression", "CallExpression"];

// ============================
// Types
// ============================

type Host = "window" | "document" | "navigator";
type Ref = { host: Host; name: string | undefined };
type Node = { type: string; start: number; end: number; loc: { start: { line: number } }; [key: string]: any };
type Pair = [string, Node];
type Shadow = { name: string; start: number; end: number };
type Scope = {
	code: string;
	lines: string[];
	propertyKeys: Set<Node>;
	hostAliases: Map<string, Host>;
	atobNames: Set<string>;
	functionCtorNames: Set<string>;
	bindings: Map<string, Array<Node | null>>;
	shadows: Map<string, Shadow[]>;
	resolving: Set<string>;
};
type RefRule = { host: Host; names: string[]; rule: RuleId };
type Hit = { rule: RuleId; detail?: string };
type NodeRule = (node: Node, scope: Scope) => Hit[];

// ============================
// Helpers
// ============================

const HOST_PROPERTIES: Record<string, Host> = {
	window: "window",
	self: "window",
	top: "window",
	parent: "window",
	frames: "window",
	globalThis: "window",
	document: "document",
	navigator: "navigator",
};

const REF_RULES: RefRule[] = [
	{
		host: "window",
		names: [
			"fetch",
			"XMLHttpRequest",
			"WebSocket",
			"EventSource",
			"importScripts",
			"RTCPeerConnection",
			"WebTransport",
		],
		rule: "network",
	},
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

function isNode(value: unknown): value is Node {
	return isRecord(value) && typeof value.type === "string";
}

/** The text of a literal string or a template with no expressions. Constants are not followed. */
function literalText(node: Node | undefined): string | undefined {
	if (node === undefined) return undefined;
	if (node.type === "Literal" && typeof node.value === "string") return node.value;
	if (node.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked;
	return undefined;
}

function resolveTemplate(node: Node, scope: Scope): string | undefined {
	const parts: string[] = [];
	for (let index = 0; index < node.quasis.length; index += 1) {
		parts.push(node.quasis[index].value.cooked);
		if (index < node.expressions.length) {
			const value = resolveString(node.expressions[index], scope);
			if (value === undefined) return undefined;
			parts.push(value);
		}
	}
	return parts.join("");
}

function resolveConcat(node: Node, scope: Scope): string | undefined {
	const left = resolveString(node.left, scope);
	const right = resolveString(node.right, scope);
	return left === undefined || right === undefined ? undefined : left + right;
}

/** ["fe", "tch"].join("") and the same with a separator; with no separator the join uses a comma. */
function resolveJoin(node: Node, scope: Scope): string | undefined {
	const callee = node.callee;
	if (callee.type !== "MemberExpression" || staticName(callee, scope) !== "join") return undefined;
	if (callee.object.type !== "ArrayExpression") return undefined;
	const separator = node.arguments.length === 0 ? "," : resolveString(node.arguments[0], scope);
	if (separator === undefined) return undefined;
	const items = callee.object.elements.map((element: Node | null) => resolveString(element ?? undefined, scope));
	return items.includes(undefined) ? undefined : items.join(separator);
}

/** The text a node stands for when it is known before the code runs: literals, templates and concatenations of them, joins, and constants. */
function resolveString(node: Node | null | undefined, scope: Scope): string | undefined {
	if (!node) return undefined;
	if (node.type === "Literal") return typeof node.value === "string" ? node.value : undefined;
	if (node.type === "TemplateLiteral") return resolveTemplate(node, scope);
	if (node.type === "Identifier") return constantOf(node.name, scope);
	if (node.type === "BinaryExpression" && node.operator === "+") return resolveConcat(node, scope);
	if (node.type === "CallExpression") return resolveJoin(node, scope);
	return undefined;
}

/** A name that has exactly one binding, a declaration or assignment whose value is known. */
function constantOf(name: string, scope: Scope): string | undefined {
	const values = scope.bindings.get(name);
	if (values === undefined || values.length !== 1 || values[0] === null) return undefined;
	if (scope.resolving.has(name)) return undefined;
	scope.resolving.add(name);
	const value = resolveString(values[0], scope);
	scope.resolving.delete(name);
	return value;
}

/** The name a member expression reads, when it is known before the code runs. */
function staticName(member: Node, scope: Scope): string | undefined {
	if (!member.computed) return member.property.name;
	return resolveString(member.property, scope);
}

function keyName(key: Node): string | undefined {
	if (key.type === "Identifier") return key.name;
	if (key.type === "Literal") return String(key.value);
	return undefined;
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

function parentMap(nodes: Node[]): Map<Node, Node> {
	const parents = new Map<Node, Node>();
	for (const node of nodes) {
		for (const child of childNodes(node)) parents.set(child, node);
	}
	return parents;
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

/** Names a binding pattern declares. Keys of object patterns are not names. */
function patternNames(pattern: Node | null | undefined): string[] {
	if (!pattern) return [];
	if (pattern.type === "Identifier") return [pattern.name];
	if (pattern.type === "AssignmentPattern") return patternNames(pattern.left);
	if (pattern.type === "RestElement") return patternNames(pattern.argument);
	if (pattern.type === "ArrayPattern") return pattern.elements.flatMap(patternNames);
	if (pattern.type === "ObjectPattern") {
		return pattern.properties.flatMap((property: Node) =>
			patternNames(property.type === "RestElement" ? property : property.value),
		);
	}
	return [];
}

function namesWithValue(pattern: Node, value: Node | null): Array<[string, Node | null]> {
	const single = pattern.type === "Identifier" ? value : null;
	return patternNames(pattern).map((name) => [name, single]);
}

function withoutValue(names: string[]): Array<[string, Node | null]> {
	return names.map((name) => [name, null]);
}

/** Every name a node binds, with its value when the binding is a plain declaration or assignment. */
function bindingsOf(node: Node): Array<[string, Node | null]> {
	if (node.type === "VariableDeclarator") return namesWithValue(node.id, node.init ?? null);
	if (node.type === "AssignmentExpression") {
		return namesWithValue(node.left, node.operator === "=" ? node.right : null);
	}
	if (node.type === "UpdateExpression") return namesWithValue(node.argument, null);
	if (node.type === "CatchClause") return withoutValue(patternNames(node.param));
	if (node.type === "ClassDeclaration") return withoutValue(patternNames(node.id));
	if (FUNCTION_TYPES.includes(node.type)) {
		return withoutValue([...patternNames(node.id), ...node.params.flatMap(patternNames)]);
	}
	return [];
}

function collectBindings(nodes: Node[]): Map<string, Array<Node | null>> {
	const bindings = new Map<string, Array<Node | null>>();
	for (const [name, value] of nodes.flatMap(bindingsOf)) {
		const list = bindings.get(name);
		if (list) list.push(value);
		else bindings.set(name, [value]);
	}
	return bindings;
}

/** The nearest function or program that holds a node, where a function declaration's name is bound. */
function enclosingScope(node: Node, parents: Map<Node, Node>): Node {
	let current = parents.get(node);
	while (current !== undefined && !FUNCTION_TYPES.includes(current.type) && current.type !== "Program") {
		current = parents.get(current);
	}
	return current ?? node;
}

/** Names a function binds for its own body: its parameters, and its own name when it is an expression. */
function shadowsOf(node: Node, parents: Map<Node, Node>): Shadow[] {
	if (!FUNCTION_TYPES.includes(node.type)) return [];
	const params = node.params.flatMap((param: Node) => patternNames(param).map((name) => ({ name, scope: node })));
	const idScope = node.type === "FunctionDeclaration" ? enclosingScope(node, parents) : node;
	const ids = patternNames(node.id).map((name) => ({ name, scope: idScope }));
	return [...params, ...ids].map(({ name, scope }) => ({ name, start: scope.start, end: scope.end }));
}

function collectShadows(nodes: Node[], parents: Map<Node, Node>): Map<string, Shadow[]> {
	const shadows = new Map<string, Shadow[]>();
	for (const shadow of nodes.flatMap((node) => shadowsOf(node, parents))) {
		const list = shadows.get(shadow.name);
		if (list) list.push(shadow);
		else shadows.set(shadow.name, [shadow]);
	}
	return shadows;
}

/** True when a local function or parameter with this name covers the identifier. */
function isShadowed(node: Node, scope: Scope): boolean {
	const shadows = scope.shadows.get(node.name) ?? [];
	return shadows.some((shadow) => shadow.start <= node.start && node.end <= shadow.end);
}

function identifierHost(node: Node, scope: Scope): Host | undefined {
	if (Object.hasOwn(HOST_PROPERTIES, node.name) && !isShadowed(node, scope)) return HOST_PROPERTIES[node.name];
	return scope.hostAliases.get(node.name);
}

/** The page object a node stands for: window, document or navigator, including names that hold one. */
function hostOf(node: Node | null | undefined, scope: Scope): Host | undefined {
	if (!node) return undefined;
	if (node.type === "Identifier") return identifierHost(node, scope);
	if (node.type !== "MemberExpression") return undefined;
	const name = staticName(node, scope);
	if (name === undefined || hostOf(node.object, scope) !== "window") return undefined;
	return Object.hasOwn(HOST_PROPERTIES, name) ? HOST_PROPERTIES[name] : undefined;
}

function refOf(node: Node, scope: Scope): Ref | undefined {
	if (node.type === "Identifier") {
		if (scope.propertyKeys.has(node) || !WINDOW_IDENTIFIERS.has(node.name) || isShadowed(node, scope)) {
			return undefined;
		}
		return { host: "window", name: node.name };
	}
	if (node.type !== "MemberExpression") return undefined;
	const host = hostOf(node.object, scope);
	return host === undefined ? undefined : { host, name: staticName(node, scope) };
}

function isRef(node: Node, scope: Scope, host: Host, name: string): boolean {
	const ref = refOf(node, scope);
	return ref !== undefined && ref.host === host && ref.name === name;
}

function isPageHost(host: Host | undefined): boolean {
	return host === "window" || host === "document";
}

function refHits(ref: Ref): Hit[] {
	if (ref.name === undefined) return [];
	const name = ref.name;
	return REF_RULES.filter((rule) => rule.host === ref.host && rule.names.includes(name)).map((rule) => ({
		rule: rule.rule,
		detail: name,
	}));
}

function isAtobCall(node: Node, scope: Scope): boolean {
	return node.type === "CallExpression" && isRef(node.callee, scope, "window", "atob");
}

function isStringExpression(node: Node | undefined, scope: Scope): boolean {
	if (node === undefined) return false;
	if (resolveString(node, scope) !== undefined) return true;
	return (
		node.type === "BinaryExpression" &&
		node.operator === "+" &&
		(isStringExpression(node.left, scope) || isStringExpression(node.right, scope))
	);
}

/** A member expression that reads constructor, such as x.constructor. */
function isConstructorMember(node: Node, scope: Scope): boolean {
	return node.type === "MemberExpression" && staticName(node, scope) === "constructor";
}

/** A value that is the Function constructor: (() => {}).constructor, x.constructor.constructor, or a name holding one. */
function isFunctionConstructor(node: Node, scope: Scope): boolean {
	if (node.type === "Identifier") return scope.functionCtorNames.has(node.name);
	if (!isConstructorMember(node, scope)) return false;
	if (FUNCTION_TYPES.includes(node.object.type)) return true;
	return isConstructorMember(node.object, scope);
}

function collectFunctionCtorNames(scope: Scope) {
	for (const [name, values] of scope.bindings) {
		const value = values.length === 1 ? values[0] : null;
		if (value !== null && isFunctionConstructor(value, scope)) scope.functionCtorNames.add(name);
	}
}

function assignedPairs(node: Node): Pair[] {
	if (node.type === "VariableDeclarator" && node.id.type === "Identifier" && node.init) {
		return [[node.id.name, node.init]];
	}
	if (node.type === "AssignmentExpression" && node.operator === "=" && node.left.type === "Identifier") {
		return [[node.left.name, node.right]];
	}
	return [];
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
	const parents = parentMap(nodes);
	const scope: Scope = {
		code,
		lines,
		propertyKeys: collectPropertyKeys(nodes),
		hostAliases: new Map(),
		atobNames: new Set(),
		functionCtorNames: new Set(),
		bindings: collectBindings(nodes),
		shadows: collectShadows(nodes, parents),
		resolving: new Set(),
	};
	collectFunctionCtorNames(scope);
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
	return ref === undefined ? [] : refHits(ref);
};

/** The same names on an object the check can't identify, such as frame.contentWindow.fetch or a parameter that holds window. */
const unknownObjectRules: NodeRule = (node, scope) => {
	if (node.type !== "MemberExpression" || hostOf(node.object, scope) !== undefined) return [];
	const name = staticName(node, scope);
	const rule = REF_RULES.find((candidate) => name !== undefined && candidate.names.includes(name));
	return rule === undefined ? [] : [{ rule: rule.rule, detail: name }];
};

/** A page property read with a name that is only known while the code runs, such as window[name]. */
const indirectRules: NodeRule = (node, scope) => {
	if (node.type !== "MemberExpression" || !node.computed) return [];
	if (node.property.type === "Literal" || resolveString(node.property, scope) !== undefined) return [];
	return isPageHost(hostOf(node.object, scope)) ? [{ rule: "indirect" }] : [];
};

function runsTextOnCall(node: Node, scope: Scope): boolean {
	if (isRef(node.callee, scope, "window", "Function") || isFunctionConstructor(node.callee, scope)) return true;
	const timer = TIMER_CALLS.some((name) => isRef(node.callee, scope, "window", name));
	return timer && isStringExpression(node.arguments[0], scope);
}

function isRunTextCall(node: Node, scope: Scope): boolean {
	return (
		RUN_TEXT_CALLS.some((name) => isRef(node.callee, scope, "window", name)) ||
		isFunctionConstructor(node.callee, scope)
	);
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
	if (callee.type !== "MemberExpression" || staticName(callee, scope) !== "addEventListener") return false;
	return KEY_EVENTS.includes(resolveString(node.arguments[0], scope) ?? "");
}

function createsScriptElement(node: Node, scope: Scope): boolean {
	const callee = node.callee;
	if (callee.type !== "MemberExpression") return false;
	const tag = node.arguments[staticName(callee, scope) === "createElementNS" ? 1 : 0];
	const isCreateCall = ["createElement", "createElementNS"].includes(staticName(callee, scope) ?? "");
	return isCreateCall && resolveString(tag, scope)?.toLowerCase() === "script";
}

function isElementUrlCall(node: Node, scope: Scope): boolean {
	const callee = node.callee;
	if (callee.type !== "MemberExpression" || staticName(callee, scope) !== "setAttribute") return false;
	const attribute = resolveString(node.arguments[0], scope) ?? "";
	const url = resolveString(node.arguments[1], scope) ?? "";
	return ELEMENT_URL_NAMES.includes(attribute) && REMOTE_URL.test(url);
}

/** new Worker or new SharedWorker whose script is not a local literal. */
function workerHit(node: Node, scope: Scope): Hit[] {
	if (node.type !== "NewExpression") return [];
	const ref = refOf(node.callee, scope);
	if (ref === undefined || ref.name === undefined || !WORKER_CALLS.includes(ref.name)) return [];
	const script = resolveString(node.arguments[0], scope);
	return script === undefined || REMOTE_URL.test(script) ? [{ rule: "network", detail: ref.name }] : [];
}

function isReflectGet(callee: Node): boolean {
	return (
		callee.type === "MemberExpression" &&
		!callee.computed &&
		callee.object.type === "Identifier" &&
		callee.object.name === "Reflect" &&
		callee.property.name === "get"
	);
}

/** Reflect.get(window, "fetch") is the same read as window.fetch. */
function reflectHits(node: Node, scope: Scope): Hit[] {
	if (node.type !== "CallExpression" || !isReflectGet(node.callee) || node.arguments.length < 2) return [];
	const host = hostOf(node.arguments[0], scope);
	if (host === undefined) return [];
	const name = resolveString(node.arguments[1], scope);
	if (name !== undefined) return refHits({ host, name });
	return isPageHost(host) ? [{ rule: "indirect" }] : [];
}

/** Calls: a function built from text, a new script element, a timer given text, a key listener, an attribute set to a remote URL, and reads by Reflect.get. */
const callRules: NodeRule = (node, scope) => {
	if (node.type !== "CallExpression" && node.type !== "NewExpression") return [];
	const hits: Hit[] = [];
	if (runsTextOnCall(node, scope) || createsScriptElement(node, scope)) hits.push({ rule: "run-text" });
	if (isRunTextCall(node, scope) && node.arguments.some((argument: Node) => containsAtob(argument, scope))) {
		hits.push({ rule: "hidden-code" });
	}
	if (isKeyListener(node, scope)) hits.push({ rule: "keys" });
	if (isElementUrlCall(node, scope)) hits.push({ rule: "network", detail: "setAttribute" });
	return [...hits, ...workerHit(node, scope), ...reflectHits(node, scope)];
};

/** Assignments: an element src or href set to a remote URL, and a key handler property on any object. */
const assignmentRules: NodeRule = (node, scope) => {
	if (node.type !== "AssignmentExpression" || node.left.type !== "MemberExpression") return [];
	const name = staticName(node.left, scope);
	const hits: Hit[] = [];
	const value = resolveString(node.right, scope) ?? "";
	if (name !== undefined && ELEMENT_URL_NAMES.includes(name) && REMOTE_URL.test(value)) {
		hits.push({ rule: "network", detail: name });
	}
	if (name !== undefined && KEY_PROPERTIES.includes(name)) hits.push({ rule: "keys" });
	return hits;
};

/** A destructuring of a page object, such as const { fetch } = window or const { cookie } = document. */
function propertyHits(property: Node, host: Host, scope: Scope): Hit[] {
	if (property.type !== "Property") return [];
	const name = property.computed ? resolveString(property.key, scope) : keyName(property.key);
	if (name !== undefined) return refHits({ host, name });
	return isPageHost(host) ? [{ rule: "indirect" }] : [];
}

const destructureRules: NodeRule = (node, scope) => {
	if (node.type === "VariableDeclarator" && node.id.type === "ObjectPattern") {
		return destructuredHits(node.id, node.init, scope);
	}
	if (node.type === "AssignmentExpression" && node.operator === "=" && node.left.type === "ObjectPattern") {
		return destructuredHits(node.left, node.right, scope);
	}
	return [];
};

function destructuredHits(pattern: Node, source: Node | null | undefined, scope: Scope): Hit[] {
	const host = hostOf(source, scope);
	if (host === undefined) return [];
	return pattern.properties.flatMap((property: Node) => propertyHits(property, host, scope));
}

/** import() of anything that is not a literal, or of a remote URL literal. */
const importRules: NodeRule = (node) => {
	if (node.type !== "ImportExpression") return [];
	const specifier = literalText(node.source);
	return specifier === undefined || REMOTE_URL.test(specifier) ? [{ rule: "network", detail: "import" }] : [];
};

/** The share of a text that is base64 letters, or of its raw source that is \x and \u escapes. */
function isHiddenText(text: string, raw: string): boolean {
	if (raw.length <= HIDDEN_MIN_LENGTH) return false;
	const base64Count = (text.match(BASE64_CHARACTER) ?? []).length;
	const escapeCount = (raw.match(ESCAPE_SEQUENCE) ?? []).reduce((total, escape) => total + escape.length, 0);
	return base64Count / text.length >= BASE64_SHARE || escapeCount / raw.length >= ESCAPE_SHARE;
}

/** Text: a password field selector, HTML that carries code, a long encoded string, and an outside address. */
const literalRules: NodeRule = (node, scope) => {
	if (!LITERAL_TYPES.includes(node.type)) return [];
	const text = resolveString(node, scope);
	if (text === undefined) return [];
	const hits: Hit[] = [];
	if (PASSWORD_FIELD.test(text)) hits.push({ rule: "passwords" });
	if (HTML_WITH_CODE.test(text)) hits.push({ rule: "run-text" });
	if (isHiddenText(text, scope.code.slice(node.start, node.end))) hits.push({ rule: "hidden-code" });
	for (const host of addressHosts(text)) hits.push({ rule: "address", detail: host });
	return hits;
};

/** A comparison of a type property with "password", such as field.type === "password". */
const comparisonRules: NodeRule = (node, scope) => {
	if (node.type !== "BinaryExpression" || !EQUALITY_OPERATORS.includes(node.operator)) return [];
	const typeAgainstPassword = (member: Node, other: Node) =>
		member.type === "MemberExpression" &&
		staticName(member, scope) === "type" &&
		resolveString(other, scope) === "password";
	const matches = typeAgainstPassword(node.left, node.right) || typeAgainstPassword(node.right, node.left);
	return matches ? [{ rule: "passwords" }] : [];
};

const NODE_RULES: NodeRule[] = [
	referenceRules,
	unknownObjectRules,
	indirectRules,
	callRules,
	assignmentRules,
	destructureRules,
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
		const hits = NODE_RULES.flatMap((rule) => rule(node, scope));
		return hits.map((hit) => finding(hit.rule, "code", locationAt(node.loc.start.line, lines), hit.detail));
	});
	const hardToRead = hardToReadFinding(code, nodes, lines);
	return hardToRead === undefined ? nodeFindings : [...nodeFindings, hardToRead];
}

function errorLine(error: unknown): number {
	const location = (error as { loc?: { line: number } }).loc;
	return location === undefined ? 1 : location.line;
}

export function checkCode(code: string): Finding[] {
	const lines = code.split(LINE_BREAK);
	let ast: Node;
	try {
		ast = ParserWithoutRedeclarationScan.parse(code, PARSE_OPTIONS) as Node;
	} catch (error) {
		return [finding("does-not-parse", "code", locationAt(errorLine(error), lines))];
	}
	return scanCode(ast, code, lines);
}
