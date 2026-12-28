// @ts-nocheck -- Bun's test globals are not part of the extension TypeScript program.
import { expect, test } from "bun:test";
import { sendWithRetry } from "#platform/sendWithRetry";

const RECEIVER_MISSING = new Error("Could not establish connection. Receiving end does not exist.");

function failThenSucceed(failures, error) {
	let calls = 0;
	return () => {
		calls++;
		return calls <= failures ? Promise.reject(error) : Promise.resolve("ok");
	};
}

test("retries while the background is not listening yet, then resolves", async () => {
	const waits = [];
	const result = await sendWithRetry(failThenSucceed(2, RECEIVER_MISSING), async (delay) => {
		waits.push(delay);
	});
	expect(result).toBe("ok");
	expect(waits.length).toBe(2);
});

test("rejects at once for errors other than a missing receiver", async () => {
	const other = new Error("Something else");
	await expect(sendWithRetry(failThenSucceed(1, other), async () => {})).rejects.toThrow("Something else");
});

test("rejects after the last attempt when the receiver never appears", async () => {
	await expect(sendWithRetry(failThenSucceed(100, RECEIVER_MISSING), async () => {})).rejects.toThrow(
		"Receiving end does not exist",
	);
});
