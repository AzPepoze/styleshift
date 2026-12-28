// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { beforeEach, expect, mock, test } from "bun:test";

const notifications = [];
const runs = [];
let platformResult = undefined;

mock.module("#runtime/helpers/notifications", () => ({
	createError: () => {},
	createWarning: () => {},
	createSuccess: () => {},
	createNotification: async (options) => {
		notifications.push(options);
	},
}));
mock.module("#platform/platform", () => ({
	setPlatform: () => {},
	getPlatform: () => ({
		runUserCode: async (request) => {
			runs.push(request);
			return platformResult;
		},
	}),
}));
const { runSettingCode } = await import("#runtime/execution/userCode");

beforeEach(() => {
	notifications.length = 0;
	runs.length = 0;
	platformResult = { ok: true };
});

test("a string setting function goes to the platform with its setting id", async () => {
	await runSettingCode("console.log(1)", "MySetting");
	expect(runs).toEqual([{ code: "console.log(1)", settingId: "MySetting", value: undefined }]);
});

test("a function setting runs directly and never reaches the platform", async () => {
	let called = false;
	await runSettingCode(() => {
		called = true;
	}, "MySetting");
	expect(called).toBe(true);
	expect(runs).toEqual([]);
});

test("an empty setting function does nothing", async () => {
	await runSettingCode(undefined, "MySetting");
	expect(runs).toEqual([]);
	expect(notifications).toEqual([]);
});

test("an unsupported answer notifies once per setting", async () => {
	platformResult = { reason: "unsupported" };
	await runSettingCode("a()", "UnsupportedOnce");
	await runSettingCode("a()", "UnsupportedOnce");
	await runSettingCode("b()", "UnsupportedTwice");
	expect(notifications.map((n) => n.icon)).toEqual(["code_off", "code_off"]);
});

test("the setting's value reaches a function and user code", async () => {
	const values = [];
	await runSettingCode((value) => values.push(value), "MySetting", 150);
	await runSettingCode("a(value)", "MySetting", 150);
	expect(values).toEqual([150]);
	expect(runs).toEqual([{ code: "a(value)", settingId: "MySetting", value: 150 }]);
});
