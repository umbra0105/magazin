/**
 * Starea copiei în Google Drive (mini-faza `copii-si-email`), în cheia de sistem `system.driveCopy`. Trimiterea o face serverul,
 * în afara aplicației (`scripts/drive.sh`), și o anunță prin comanda internă `system-record.mjs drive` (nicio cale deschisă din
 * internet). Fără configurare nu există nicio problemă: magazinul merge ca înainte.
 *
 * E o problemă când ultima trimitere a eșuat, când nu a ajuns nicio copie de peste `DRIVE_MAX_AGE_HOURS` sau când contul Google
 * e aproape plin (sub `DRIVE_LOW_SPACE_PERCENT` % liber).
 */
import type { PrismaClient } from "@ecom/db";
import {
  lockSystem,
  readSystemValue,
  recordSystemAudit,
  writeSystemValue,
  type SystemDb,
  type SystemValue,
} from "./state";

/** O zi, plus timpul unei trimiteri mari. */
export const DRIVE_MAX_AGE_HOURS = 36;
export const DRIVE_LOW_SPACE_PERCENT = 10;

export type DriveState = NonNullable<SystemValue<"driveCopy">>;

export type DriveHealth =
  /** Drive nu e configurat (sau a fost deconectat) */
  | "not_configured"
  /** conectat, fără nicio problemă, dar și fără o copie recentă (abia conectat, restaurare) */
  | "pending"
  | "ok"
  /** ultima trimitere a eșuat */
  | "failed"
  /** nicio copie ajunsă de peste 36 de ore */
  | "overdue"
  /** contul Google e aproape plin */
  | "space_low";

export type DriveProblem = "failed" | "overdue" | "space_low";

export interface DriveStatus {
  health: DriveHealth;
  lastSuccessAt: Date | null;
}

export type DriveEvent =
  | { type: "configured" }
  | { type: "removed" }
  | { type: "success"; totalBytes?: number; freeBytes?: number }
  | { type: "failed" }
  | { type: "after_update"; startedAt: Date }
  | { type: "restored"; configured: boolean };

const moment = (iso: string): number => {
  const value = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(value) ? 0 : value;
};

export function isDriveProblem(health: DriveHealth): health is DriveProblem {
  return health === "failed" || health === "overdue" || health === "space_low";
}

export function evaluateDrive(state: DriveState | null, now: Date): DriveStatus {
  if (!state?.configured) return { health: "not_configured", lastSuccessAt: null };
  const success = moment(state.lastSuccessAt);
  const lastSuccessAt = success ? new Date(success) : null;
  const age = (at: number) => now.getTime() - at;
  const limit = DRIVE_MAX_AGE_HOURS * 3_600_000;
  if (moment(state.lastFailureAt) > success) return { health: "failed", lastSuccessAt };
  if (age(Math.max(success, moment(state.since))) > limit) {
    return { health: "overdue", lastSuccessAt };
  }
  const { totalBytes, freeBytes } = state;
  if (totalBytes > 0 && freeBytes >= 0 && freeBytes * 100 < totalBytes * DRIVE_LOW_SPACE_PERCENT) {
    return { health: "space_low", lastSuccessAt };
  }
  return { health: success > 0 && age(success) <= limit ? "ok" : "pending", lastSuccessAt };
}

/** Starea nouă după un eveniment de pe server. `alertActive` = există deja un avertisment deschis. */
export function applyDriveEvent(
  state: DriveState | null,
  event: DriveEvent,
  context: { now: Date; alertActive: boolean },
): DriveState | null {
  const now = context.now.toISOString();
  const current: DriveState = state ?? {
    configured: false,
    since: now,
    lastSuccessAt: "",
    lastFailureAt: "",
    totalBytes: -1,
    freeBytes: -1,
  };
  switch (event.type) {
    case "configured":
      // o reconectare nu ascunde o problemă; o conectare nouă pornește fereastra de acum
      return current.configured
        ? current
        : { ...current, configured: true, since: now, lastFailureAt: "" };
    case "removed":
      return { ...current, configured: false };
    case "success":
      return {
        ...current,
        configured: true,
        lastSuccessAt: now,
        totalBytes: event.totalBytes ?? -1,
        freeBytes: event.freeBytes ?? -1,
      };
    case "failed":
      return { ...current, configured: true, lastFailureAt: now };
    case "after_update": {
      if (!state?.configured || context.alertActive) return state;
      const duringUpdate = moment(state.lastFailureAt) >= event.startedAt.getTime();
      return { ...state, since: now, lastFailureAt: duringUpdate ? "" : state.lastFailureAt };
    }
    case "restored":
      // datele din copie sunt ale momentului ei: contează doar dacă ACEST server are Drive conectat
      if (!state && !event.configured) return null;
      return { ...current, configured: event.configured, since: now, lastFailureAt: "" };
  }
}

/** Scrie un eveniment (în tranzacția apelantului), cu rând de audit. */
export async function recordDriveEvent(
  db: SystemDb,
  event: DriveEvent,
  options: { now?: () => Date } = {},
): Promise<void> {
  const now = (options.now ?? (() => new Date()))();
  await lockSystem(db);
  const state = await readSystemValue(db, "driveCopy");
  const alertActive = (await readSystemValue(db, "driveAlert")) !== null;
  const next = applyDriveEvent(state, event, { now, alertActive });
  if (!next) return;
  await writeSystemValue(db, "driveCopy", next);
  await recordSystemAudit(db, {
    action: "system.drive_recorded",
    entityId: "system.driveCopy",
    after: { event: event.type, ...next },
  });
}

export async function readDriveStatus(
  db: Pick<PrismaClient, "setting">,
  now: Date,
): Promise<DriveStatus> {
  return evaluateDrive(await readSystemValue(db, "driveCopy"), now);
}
