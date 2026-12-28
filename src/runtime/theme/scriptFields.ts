// ============================
// Config
// ============================

export const SCRIPT_FIELDS = [
	"clickFunction",
	"setupFunction",
	"updateFunction",
	"enableFunction",
	"disableFunction",
	"uiFunction",
];
export const CSS_FIELDS = ["constantCss", "varCss"];

// ============================
// Helpers
// ============================

type StripResult = { value: unknown; removed: number };

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True for a function-valued script field, or a CSS field that is not a string. */
export function isScriptField(key: string, value: unknown): boolean {
	if (SCRIPT_FIELDS.includes(key)) return true;
	return CSS_FIELDS.includes(key) && typeof value !== "string";
}

function stripArray(list: unknown[]): StripResult {
	let removed = 0;
	const value = list.map((item) => {
		const result = stripAt(item);
		removed += result.removed;
		return result.value;
	});
	return { value, removed };
}

function stripObject(object: Record<string, unknown>): StripResult {
	let removed = 0;
	const value: Record<string, unknown> = {};
	for (const [key, child] of Object.entries(object)) {
		if (isScriptField(key, child)) {
			removed++;
			continue;
		}
		const result = stripAt(child);
		removed += result.removed;
		value[key] = result.value;
	}
	return { value, removed };
}

function stripAt(value: unknown): StripResult {
	if (Array.isArray(value)) return stripArray(value);
	if (isPlainObject(value)) return stripObject(value);
	return { value, removed: 0 };
}

// ============================
// Main logic
// ============================

/** Returns a copy without script fields at any depth, and how many fields were removed. */
export function removeScriptFields<T>(value: T): { value: T; removed: number } {
	const result = stripAt(value);
	return { value: result.value as T, removed: result.removed };
}
