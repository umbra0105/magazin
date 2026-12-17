/**
 * Pornirea extensiilor într-un proces (aplicația sau worker-ul). Idempotentă: un al doilea apel în același proces (de
 * exemplu la reîncărcarea la cald în dezvoltare) întoarce raportul existent, fără să reîncarce codul.
 */
import { getLogger } from "@ecom/shared";
import { loadExtensions } from "./loader";
import { extensionsState, type LoadReport } from "./registry";

export interface BootOptions {
  /** Folderul `extensions/` (variabila `EXTENSIONS_DIR`); `null` = nicio cale configurată. */
  dir: string | null;
  coreVersion: string;
  /** Citește modul sigur din bază; o eroare înseamnă «nu e pornit» (pornirea nu se blochează). */
  readSafeMode: () => Promise<boolean>;
}

export async function bootExtensions(options: BootOptions): Promise<LoadReport> {
  const existing = extensionsState().report;
  if (existing) return existing;
  let safeMode = false;
  if (options.dir) {
    try {
      safeMode = await options.readSafeMode();
    } catch (error) {
      getLogger().warn(
        { error: error instanceof Error ? error.name : "necunoscută" },
        "modul sigur al extensiilor nu s-a putut citi; încarc extensiile",
      );
    }
  }
  return loadExtensions({ dir: options.dir, coreVersion: options.coreVersion, safeMode });
}
