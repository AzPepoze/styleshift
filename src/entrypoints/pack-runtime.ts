import { PACK_RUNTIME_GLOBAL } from "../api/pack";
import * as runtime from "../index";
import type { PackRuntimeConfig } from "../platform/packs/types";
import { installUserScriptPlatform } from "../platform/userScript";

// The pack wrapper passes these as function arguments. They are not on globalThis.
declare const STYLESHIFT_CONFIG: PackRuntimeConfig;
declare const STYLESHIFT_PACK_TOKEN: string;

installUserScriptPlatform(STYLESHIFT_CONFIG, STYLESHIFT_PACK_TOKEN);
(globalThis as Record<string, unknown>)[PACK_RUNTIME_GLOBAL] = runtime;
