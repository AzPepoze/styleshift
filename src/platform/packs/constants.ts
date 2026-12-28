// Names the pack wrapper passes to the runtime as function arguments.
export const PACK_CONFIG_ARG = "STYLESHIFT_CONFIG";
export const PACK_TOKEN_ARG = "STYLESHIFT_PACK_TOKEN";

export function packStorageKey(packId: string): string {
	return `pack:${packId}`;
}
