// Names the pack wrapper passes to the runtime as function arguments.
export const PACK_CONFIG_ARG = "STYLESHIFT_CONFIG";
export const PACK_TOKEN_ARG = "STYLESHIFT_PACK_TOKEN";

// The port a pack opens to the background. The background matches this name.
export const PACK_PORT_NAME = "styleshift-pack";

export function packStorageKey(packId: string): string {
	return `pack:${packId}`;
}
