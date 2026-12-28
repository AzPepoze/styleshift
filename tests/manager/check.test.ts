// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { checkPack, newFindings, parseMatchPattern } from "../../src/manager/check";

const HEADER = {
	format: 1,
	id: "starter",
	name: "Starter",
	version: "1.0.0",
	runtime: "^1.0.0",
	matches: ["https://example.com/*"],
	runAt: "document_start",
	allFrames: false,
};
const CHECKBOX = { type: "checkbox", id: "Toggle", name: "Toggle", value: false };

function codePack(code, extra = {}) {
	return { ...HEADER, code, ...extra };
}

function dataPack(data) {
	return { ...HEADER, data };
}

function rulesOf(pack) {
	return checkPack(pack).map((item) => item.rule);
}

function ruleFound(code, rule) {
	return { code, found: rulesOf(codePack(code)).includes(rule) };
}

function expectHits(rule, codes) {
	for (const code of codes) expect(ruleFound(code, rule)).toEqual({ code, found: true });
}

function expectMisses(rule, codes) {
	for (const code of codes) expect(ruleFound(code, rule)).toEqual({ code, found: false });
}

function findingOf(pack, rule) {
	return checkPack(pack).find((item) => item.rule === rule);
}

test("network flags fetch, its aliases and the other request APIs", () => {
	expectHits("network", [
		`fetch("/x");`,
		`window.fetch("/x");`,
		`globalThis["fetch"]("/x");`,
		`const f = fetch; f("/x");`,
		`const w = window; w.fetch("/x");`,
		`new XMLHttpRequest();`,
		`new WebSocket("wss://a.example/");`,
		`new EventSource("/events");`,
		`navigator.sendBeacon("/beacon", "x");`,
		`importScripts("helper.js");`,
		`const url = "/a"; import(url);`,
		`import("https://cdn.example/x.js");`,
		`const img = document.createElement("img"); img.src = "https://cdn.example/a.png";`,
		`const link = document.createElement("link"); link.setAttribute("href", "https://cdn.example/a.css");`,
	]);
});

test("network leaves ordinary names and local URLs alone", () => {
	expectMisses("network", [
		`const fetchCount = 1; console.log(fetchCount);`,
		`const options = { fetch: 1 };`,
		`img.src = "/local.png";`,
		`img.src = "data:image/png;base64,AAAA";`,
		`import("./local.js");`,
		`link.setAttribute("title", "https://cdn.example/a.css");`,
		`console.log("fetch the data");`,
	]);
});

test("run-text flags eval, Function and timers given text", () => {
	expectHits("run-text", [
		`eval("1");`,
		`window.eval("1");`,
		`const e = eval; e("1");`,
		`new Function("return 1");`,
		`Function("return 1")();`,
		`setTimeout("alert(1)", 10);`,
		`setInterval("tick(" + n + ")", 10);`,
	]);
});

test("run-text leaves functions passed to timers and type checks alone", () => {
	expectMisses("run-text", [
		`setTimeout(() => 1, 10);`,
		`setInterval(tick, 10);`,
		`const ok = value instanceof Function;`,
		`evaluate(1);`,
		`const word = "eval";`,
	]);
});

test("cookies flags document.cookie and cookieStore", () => {
	expectHits("cookies", [
		`document.cookie = "a=b";`,
		`const all = document.cookie;`,
		`window.document.cookie = "a=b";`,
		`const d = document; d.cookie = "a=b";`,
		`cookieStore.get("a");`,
		`window.cookieStore.set("a", "b");`,
	]);
});

test("cookies leaves similar names alone", () => {
	expectMisses("cookies", [`document.cookies = 1;`, `const cookieJar = 1;`, `document.title = "cookie";`]);
});

test("page-storage flags localStorage, sessionStorage and indexedDB", () => {
	expectHits("page-storage", [
		`localStorage.setItem("a", "b");`,
		`sessionStorage.getItem("x");`,
		`indexedDB.open("db");`,
		`window.localStorage.clear();`,
	]);
});

test("page-storage leaves similar names alone", () => {
	expectMisses("page-storage", [`const storage = {};`, `myLocalStorageHelper();`, `const note = "localStorage";`]);
});

test("passwords flags a password field selector or a type check", () => {
	expectHits("passwords", [
		`document.querySelector('input[type="password"]');`,
		`el.matches("[type=password]");`,
		`const field = "<input type='password'>";`,
		`if (input.type === "password") {}`,
		`if ("password" == field.type) {}`,
	]);
});

test("passwords leaves text about passwords alone", () => {
	expectMisses("passwords", [
		`const message = "Your password is wrong";`,
		`if (input.type === "text") {}`,
		`const label = "passwordless login";`,
		`const kind = "type password";`,
	]);
});

test("keys flags key listeners on window and document", () => {
	expectHits("keys", [
		`document.addEventListener("keydown", handle);`,
		`window.addEventListener("input", handle);`,
		`document.onkeyup = handle;`,
		`const w = window; w.addEventListener("keypress", handle);`,
	]);
});

test("keys leaves other events alone", () => {
	expectMisses("keys", [
		`form.addEventListener("click", handle);`,
		`window.addEventListener("resize", handle);`,
		`document.addEventListener("click", handle);`,
	]);
});

test("hidden-code flags a long base64 or escape-encoded string", () => {
	expectHits("hidden-code", [
		`const blob = "${"QUJD".repeat(300)}";`,
		`const blob = "${"\\x41".repeat(300)}";`,
		`const blob = "${"\\u0041".repeat(300)}";`,
	]);
});

test("hidden-code flags atob feeding a run-text call", () => {
	expectHits("hidden-code", [`eval(atob("ZG9jdW1lbnQ="));`, `const text = atob(source); Function(text);`]);
});

test("hidden-code leaves short encoded strings and plain text alone", () => {
	expectMisses("hidden-code", [
		`const short = "${"QUJD".repeat(20)}";`,
		`const words = "${"The quick brown fox jumps over the lazy dog. ".repeat(40)}";`,
		`const decoded = atob("ZG9j");`,
	]);
});

test("indirect flags a computed page property with a name built at run time", () => {
	expectHits("indirect", [`window[name];`, `document[key];`, `globalThis[part + "x"];`]);
});

test("indirect leaves literal keys and other objects alone", () => {
	expectMisses("indirect", [`window["fetchCount"];`, `window[0];`, `window.location;`, `config[name];`]);
});

test("hard-to-read flags a line over 5000 characters outside strings", () => {
	const longLine = "x=1;".repeat(1500);
	expectHits("hard-to-read", [longLine]);
});

test("hard-to-read flags a file whose average line is over 300 characters", () => {
	const wideLine = `${"1 + ".repeat(120)}1;`;
	expectHits("hard-to-read", [`${wideLine}\n${wideLine}`]);
});

test("hard-to-read leaves a long string inside a normal file alone", () => {
	const shortLines = "const short = 1;\n".repeat(30);
	const longString = `const text = "${"a".repeat(6000)}";`;
	expectMisses("hard-to-read", [`${shortLines}${longString}`]);
});

test("does-not-parse reports code that is not valid, on the failing line", () => {
	const pack = codePack("const a = 1;\nconst = ;");
	const item = findingOf(pack, "does-not-parse");
	expect(item.severity).toBe("danger");
	expect(item.where).toBe("code");
	expect(item.line).toBe(2);
	expect(item.excerpt).toBe("const = ;");
});

test("code findings carry a line, an excerpt of at most 160 characters and a plain message", () => {
	const pack = codePack(`const a = 1;\nconst b = ${"x".repeat(300)};\nfetch("/x");`);
	const item = findingOf(pack, "network");
	expect(item.line).toBe(3);
	expect(item.excerpt).toBe('fetch("/x");');
	expect(item.message).toBe("The pack can send data to other servers over the network.");
	const longExcerpt = findingOf(codePack(`const b = "${"x".repeat(300)}"; fetch(1);`), "network");
	expect(longExcerpt.excerpt.length).toBeLessThanOrEqual(160);
});

test("css-url flags a remote url() or @import in the css text", () => {
	expect(rulesOf({ ...HEADER, css: "body { background: url(https://evil.example/a.png); }" })).toContain("css-url");
	expect(rulesOf({ ...HEADER, css: '@import "//cdn.example/x.css";' })).toContain("css-url");
	expect(findingOf({ ...HEADER, css: "a {}\nbody { background: url(//x.example/a.png); }" }, "css-url").line).toBe(2);
});

test("css-url leaves local and data urls alone", () => {
	const css = 'body { background: url(/images/a.png); } a { b: url(data:image/png;base64,AAAA); } @import "local.css";';
	expect(rulesOf({ ...HEADER, css })).not.toContain("css-url");
});

test("css-url flags remote CSS in the data fields at any depth", () => {
	const enableCss = "body { background: url(//x.example/a.png); }";
	const data = { items: [{ category: "Look", settings: [{ ...CHECKBOX, enableCss }] }] };
	expect(findingOf(dataPack(data), "css-url").where).toBe("data");
	const optionCss = {
		items: [
			{
				category: "Look",
				settings: [
					{ type: "dropdown", id: "d", name: "d", value: "a", options: [{ label: "a", value: "a", enableCss }] },
				],
			},
		],
	};
	expect(rulesOf(dataPack(optionCss))).toContain("css-url");
});

test("css-url leaves remote text outside the CSS fields alone", () => {
	const data = {
		items: [{ category: "Look", settings: [{ ...CHECKBOX, description: "See url(//x.example/a.png)" }] }],
	};
	expect(rulesOf(dataPack(data))).not.toContain("css-url");
});

test("all-sites flags <all_urls> and a host of * as info", () => {
	const allUrls = findingOf(codePack("1;", { matches: ["<all_urls>"] }), "all-sites");
	expect(allUrls.severity).toBe("info");
	expect(rulesOf(codePack("1;", { matches: ["*://*/*"] }))).toContain("all-sites");
});

test("all-sites leaves a site list alone", () => {
	expect(rulesOf(codePack("1;", { matches: ["https://*.a.com/*", "https://example.com/x/*"] }))).not.toContain(
		"all-sites",
	);
});

test("newFindings compares rule and place, not line numbers", () => {
	const before = [{ rule: "network", severity: "warning", message: "m", where: "code", line: 1 }];
	const after = [
		{ rule: "network", severity: "warning", message: "m", where: "code", line: 9 },
		{ rule: "keys", severity: "warning", message: "m", where: "code", line: 2 },
		{ rule: "css-url", severity: "warning", message: "m", where: "css", line: 1 },
	];
	expect(newFindings(before, after).map((item) => item.rule)).toEqual(["keys", "css-url"]);
});

test("parseMatchPattern splits a pattern and refuses <all_urls>", () => {
	expect(parseMatchPattern("*://*.a.com/x/*")).toEqual({ scheme: "*", host: "*.a.com", path: "/x/*" });
	expect(parseMatchPattern("file:///*")).toEqual({ scheme: "file", host: "", path: "/*" });
	expect(parseMatchPattern("<all_urls>")).toBeUndefined();
});

test("destructuring a page object flags the read names", () => {
	expectHits("network", [`const { fetch: f } = window;`, `const { fetch } = globalThis;`]);
	expectHits("cookies", [`const { cookie } = document;`]);
});

test("destructuring leaves other names and objects alone", () => {
	expectMisses("network", [`const { fetchCount } = window;`, `const { x } = config;`]);
});

test("other names of the global object reach the same APIs", () => {
	expectHits("network", [`self.fetch("/x");`, `top.fetch("/x");`, `parent.fetch("/x");`, `frames.fetch("/x");`]);
	expectHits("network", [`Reflect.get(window, "fetch")("/x");`]);
});

test("Reflect.get leaves other names alone", () => {
	expectMisses("network", [`Reflect.get(config, "fetch")("/x");`, `Reflect.get(window, "title");`]);
});

test("run-text flags the Function constructor reached through a constructor", () => {
	expectHits("run-text", [`(() => {}).constructor("return 1");`, `x.constructor.constructor("return 1");`]);
});

test("run-text leaves plain constructor reads alone", () => {
	expectMisses("run-text", [`this.constructor.name;`, `new this.constructor();`]);
});

test("network flags the connection APIs and workers with a script that is not local", () => {
	expectHits("network", [
		`new RTCPeerConnection();`,
		`new WebTransport("https://a.example/");`,
		`new SharedWorker("https://cdn.example/w.js");`,
		`new Worker(scriptUrl);`,
	]);
	expectMisses("network", [`new Worker("/w.js");`]);
});

test("keys flags a key listener on any element", () => {
	expectHits("keys", [`form.addEventListener("keydown", handle);`]);
});

test("names built from literals resolve to the name they make", () => {
	expectHits("network", [`window["fe" + "tch"]("/x");`, `window[["fe", "tch"].join("")]("/x");`]);
	expectHits("network", [`const n = "fetch"; window[n]("/x");`, `window[\`fetch\`]("/x");`]);
	expectHits("passwords", [`const sel = "type=" + "password";`]);
	expectMisses("network", [`window["fe" + "tchCount"];`]);
});

test("setTimeout given a constant string is run-text", () => {
	expectHits("run-text", [`const code = "alert(1)"; setTimeout(code, 10);`]);
	expectMisses("run-text", [`const label = "alert(1)"; setTimeout(tick, 10);`]);
});

test("a local function or parameter with a global's name is not a network call", () => {
	expectMisses("network", [`function fetch(u) {}`, `function run(fetch) { fetch("/x"); }`]);
	expectHits("network", [`function run() { fetch("/x"); }`]);
});

test("css escapes and image-set urls are css-url", () => {
	expect(rulesOf({ ...HEADER, css: "body { background: \\75rl(https://evil.example/a.png); }" })).toContain("css-url");
	expect(rulesOf({ ...HEADER, css: 'a { background: image-set("https://cdn.example/a.png" 1x); }' })).toContain(
		"css-url",
	);
	expect(rulesOf({ ...HEADER, css: 'a { background: image-set("/a.png" 1x); }' })).not.toContain("css-url");
});

test("address reports each outside host once, and skips the w3 namespace", () => {
	const hosts = checkPack(codePack(`const a = "https://api.example.net/x"; const b = "wss://api.example.net/y";`))
		.filter((item) => item.rule === "address")
		.map((item) => item.detail);
	expect(hosts).toEqual(["api.example.net"]);
	expect(rulesOf(codePack(`const ns = "http://www.w3.org/2000/svg";`))).not.toContain("address");
});

test("network, cookies and page-storage findings carry the API name", () => {
	expect(findingOf(codePack(`localStorage.getItem("a");`), "page-storage").detail).toBe("localStorage");
	expect(findingOf(codePack(`new WebSocket("wss://a.example/");`), "network").detail).toBe("WebSocket");
});

test("a page API read from an object the check can't identify is still reported", () => {
	expectHits("network", [
		`api.fetch("/x");`,
		`frame.contentWindow.fetch("/x");`,
		`(function (w) { w.fetch("/x"); })(window);`,
		`[window][0].fetch("/x");`,
	]);
	expectMisses("network", [`api.fetchCount();`, `const options = { fetch: 1 };`]);
});

test("run-text flags a new script element and HTML that carries code", () => {
	expectHits("run-text", [
		`document.createElement("script");`,
		`box.innerHTML = "<img src=x onerror=alert(1)>";`,
		`box.innerHTML = "<script>alert(1)</scr" + "ipt>";`,
	]);
	expectMisses("run-text", [
		`document.createElement("div");`,
		`box.innerHTML = "<p class='on'>Turned on = yes</p>";`,
		`console.log("script");`,
	]);
});
