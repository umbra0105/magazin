/**
 * Datele ecranelor «Sistem» (Faza 19), legate de serviciile aplicației. Doar citiri; scrierile sunt în `@ecom/core` (`system/`).
 * Nicio cerere de rețea: versiunea disponibilă vine din baza de date (scrisă de `update.sh --check`, dintr-un manifest local).
 */
import { join, resolve } from "node:path";
import { APP_VERSION } from "@ecom/config";
import { readChangelog, readSystemState } from "@ecom/core";
import { getDb } from "@ecom/db";
import { extensionsState } from "@ecom/extensions";
import { compareSemver, isValidSemver } from "@ecom/config";

/** Rădăcina imaginii: `/app` în producție (serverul pornește de acolo), apps/web în dezvoltare. */
const appRoot = (): string => resolve(process.cwd());

export function integrityLocation(): { root: string; manifestPath: string } {
  const root = appRoot();
  return { root, manifestPath: join(root, "integrity.json") };
}

export async function loadExtensionsView() {
  const state = extensionsState();
  const system = await readSystemState(getDb());
  const health = state.health;
  return {
    report: state.report,
    safeMode: system.extensionsSafeMode,
    folderConfigured: Boolean(process.env["EXTENSIONS_DIR"]?.trim()),
    runtimeOff: new Set(
      [...health.entries()].filter(([, value]) => value.disabledReason).map(([name]) => name),
    ),
  };
}

export async function loadUpdatesView() {
  const system = await readSystemState(getDb());
  const root = appRoot();
  const changelog = await readChangelog([
    join(root, "CHANGELOG.md"),
    join(root, "..", "..", "CHANGELOG.md"),
  ]);
  const stored = system.appVersion;
  const databaseNewer =
    isValidSemver(stored) && isValidSemver(APP_VERSION) && compareSemver(stored, APP_VERSION) > 0;
  return {
    codeVersion: APP_VERSION,
    databaseVersion: stored,
    databaseNewer,
    available: system.availableUpdate,
    history: system.updateHistory,
    integrity: system.integrity,
    changelog,
  };
}
