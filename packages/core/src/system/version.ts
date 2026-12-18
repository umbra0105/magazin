/**
 * Alinierea versiunii din bază cu cea din cod (Faza 19). Se rulează la fiecare pornire a stivei (serviciul `migrate`, după
 * migrări și seed): după o actualizare, baza spune versiunea nouă. O nepotrivire e un AVERTISMENT, niciodată o eroare:
 * dacă baza are o versiune mai nouă decât codul (cod mai vechi peste o bază nouă), nu se suprascrie nimic.
 */
import { ValidationError } from "@ecom/shared";
import { compareSemver, isValidSemver } from "@ecom/config";
import {
  lockSystem,
  readSystemValue,
  recordSystemAudit,
  writeSystemValue,
  type SystemDb,
} from "./state";

export type AlignStatus = "initialized" | "aligned" | "upgraded" | "repaired" | "database_newer";

export interface AlignResult {
  status: AlignStatus;
  changed: boolean;
  /** Ce era în bază (gol dacă nu era nimic). */
  stored: string;
  /** Versiunea din cod. */
  code: string;
}

export async function alignAppVersion(
  db: SystemDb,
  input: { codeVersion: string; now?: () => Date },
): Promise<AlignResult> {
  const code = input.codeVersion;
  if (!isValidSemver(code))
    throw new ValidationError(`versiunea din cod nu e validă: «${String(code).slice(0, 40)}»`);
  await lockSystem(db);
  const stored = await readSystemValue(db, "appVersion");
  const write = async (status: AlignStatus): Promise<AlignResult> => {
    await writeSystemValue(db, "appVersion", code);
    await recordSystemAudit(db, {
      action: "system.version_aligned",
      entityId: "system.appVersion",
      before: { version: stored },
      after: { version: code, status },
    });
    return { status, changed: true, stored, code };
  };
  if (stored === code) return { status: "aligned", changed: false, stored, code };
  if (stored === "") return write("initialized");
  if (!isValidSemver(stored)) return write("repaired");
  const order = compareSemver(stored, code);
  if (order < 0) return write("upgraded");
  if (order > 0) return { status: "database_newer", changed: false, stored, code };
  // aceeași versiune cu metadate de build diferite: considerată aliniată
  return { status: "aligned", changed: false, stored, code };
}
