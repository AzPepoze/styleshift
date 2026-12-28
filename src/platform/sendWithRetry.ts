import { sleep } from "../runtime/helpers/utilities";

// ============================
// Config
// ============================

const RECEIVER_MISSING_ERROR = "Receiving end does not exist";
// The background is not listening yet right after install or update (bugzilla 1474727).
const SEND_ATTEMPTS = 10;
const RETRY_INTERVAL_MS = 1000;

// ============================
// Helpers
// ============================

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function isReceiverMissing(error: unknown): boolean {
	return errorText(error).includes(RECEIVER_MISSING_ERROR);
}

// ============================
// Main logic
// ============================

/**
 * Runs a send, retrying only while nobody is listening yet.
 * Rejects with the last error when the send failed for good.
 */
export async function sendWithRetry<T>(
	send: () => Promise<T>,
	wait: (delay: number) => Promise<void> = sleep,
): Promise<T> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await send();
		} catch (error) {
			if (!isReceiverMissing(error) || attempt >= SEND_ATTEMPTS) throw error;
			await wait(RETRY_INTERVAL_MS);
		}
	}
}
