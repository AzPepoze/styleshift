// Names the pack wrapper passes to the runtime as function arguments.
export const PACK_CONFIG_ARG = "STYLESHIFT_CONFIG";
export const PACK_TOKEN_ARG = "STYLESHIFT_PACK_TOKEN";

// The port a pack opens to the background. The name must not hold the reserved token: pack runtimes rename it per pack.
export const PACK_PORT_NAME = "pack-runtime-port";

export function packStorageKey(packId: string): string {
	return `pack:${packId}`;
}
