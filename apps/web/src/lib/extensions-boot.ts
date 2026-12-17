import { APP_VERSION } from "@ecom/config";
import { readSystemValue } from "@ecom/core";
import { getDb } from "@ecom/db";
import { bootExtensions } from "@ecom/extensions";
import { getLogger } from "@ecom/shared";

/**
 * Încarcă extensiile de comportament la pornirea serverului (Faza 19), din folderul `EXTENSIONS_DIR` (montat doar-citire).
 * Fără variabilă sau fără folder: nimic de făcut. O eroare nu oprește niciodată pornirea.
 */
export async function bootWebExtensions(): Promise<void> {
  try {
    await bootExtensions({
      dir: process.env["EXTENSIONS_DIR"]?.trim() || null,
      coreVersion: APP_VERSION,
      readSafeMode: async () => readSystemValue(getDb(), "extensionsSafeMode"),
    });
  } catch (error) {
    getLogger().error(
      { error: error instanceof Error ? error.name : "necunoscută" },
      "extensiile nu s-au putut încărca; pornesc fără ele",
    );
  }
}
