import { PACK_RUNTIME_GLOBAL } from "../api/pack";
import * as runtime from "../index";

(globalThis as Record<string, unknown>)[PACK_RUNTIME_GLOBAL] = runtime;
