/**
 * Istoricul actualizărilor și versiunea disponibilă (Faza 19). Le scrie `update.sh` prin scriptul `system-record.ts`, după
 * fiecare încercare, în cheile de sistem `system.updateHistory` și `system.availableUpdate`. Fără apeluri către exterior:
 * versiunea disponibilă vine dintr-un manifest local (`release.json` dintr-o arhivă), nu de pe rețea.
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

export const UPDATE_RESULTS = ["success", "rolled_back", "failed", "refused"] as const;
export type UpdateResult = (typeof UPDATE_RESULTS)[number];
export const HISTORY_LIMIT = 50;

/** Fără caractere de control; nota vine dintr-un script, nu din utilizator, dar ajunge în ecran și în audit. */
function clean(text: string, max: number): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    out += code < 32 || code === 127 ? " " : char;
  }
  return out.trim().slice(0, max);
}

export interface RecordUpdateInput {
  from: string;
  to: string;
  result: UpdateResult;
  note: string;
  now?: () => Date;
}

export async function recordUpdate(db: SystemDb, input: RecordUpdateInput): Promise<void> {
  if (!isValidSemver(input.from)) throw new ValidationError("versiunea «de la» nu e validă");
  if (!isValidSemver(input.to)) throw new ValidationError("versiunea «la» nu e validă");
  if (!(UPDATE_RESULTS as readonly string[]).includes(input.result)) {
    throw new ValidationError("rezultat de actualizare necunoscut");
  }
  const now = (input.now ?? (() => new Date()))();
  await lockSystem(db);
  const history = await readSystemValue(db, "updateHistory");
  const entry = {
    at: now.toISOString(),
    from: input.from,
    to: input.to,
    result: input.result,
    note: clean(input.note, 300),
  };
  await writeSystemValue(db, "updateHistory", [entry, ...history].slice(0, HISTORY_LIMIT));
  await recordSystemAudit(db, {
    action: "system.update_recorded",
    entityId: "system.updateHistory",
    after: entry,
  });
  if (input.result === "success") {
    const available = await readSystemValue(db, "availableUpdate");
    if (available && compareSemver(available.version, input.to) <= 0) {
      await writeSystemValue(db, "availableUpdate", null);
    }
  }
}

export type RecordAvailableResult = { recorded: true } | { recorded: false; reason: "not_newer" };

export async function recordAvailableUpdate(
  db: SystemDb,
  input: { version: string; notes: string; now?: () => Date },
): Promise<RecordAvailableResult> {
  if (!isValidSemver(input.version)) throw new ValidationError("versiunea disponibilă nu e validă");
  const now = (input.now ?? (() => new Date()))();
  await lockSystem(db);
  const installed = await readSystemValue(db, "appVersion");
  if (
    installed !== "" &&
    isValidSemver(installed) &&
    compareSemver(input.version, installed) <= 0
  ) {
    return { recorded: false, reason: "not_newer" };
  }
  const value = {
    version: input.version,
    checkedAt: now.toISOString(),
    notes: clean(input.notes, 500),
  };
  await writeSystemValue(db, "availableUpdate", value);
  await recordSystemAudit(db, {
    action: "system.update_available",
    entityId: "system.availableUpdate",
    after: value,
  });
  return { recorded: true };
}
