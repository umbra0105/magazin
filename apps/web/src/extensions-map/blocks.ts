/**
 * GENERAT de scripts/generate-extension-ui.mjs: nu edita și nu comite. Blocurile CMS noi din extensii (Faza 19); la încărcare le
 * înregistrează în nucleu, ca editorul și validarea să le cunoască. Fără extensii: listă goală.
 */
import { registerExtensionBlocks } from "@ecom/core";
import type { ExtensionBlockModule } from "./block-types";

export const EXTENSION_BLOCKS: readonly ExtensionBlockModule[] = [];

registerExtensionBlocks(EXTENSION_BLOCKS.map((block) => block.definition));
