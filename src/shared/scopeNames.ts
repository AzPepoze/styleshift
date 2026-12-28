// The token framework sources use for every engine-owned name. Builds and packs replace it with an id.
const RESERVED_TOKEN = /\bstyleshift-(?=[a-z])/g;

/** Replaces the reserved token with "<id>-" in one source text. */
export function scopeNames(source: string, id: string): string {
	return source.replace(RESERVED_TOKEN, `${id}-`);
}
