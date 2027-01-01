/**
 * Starea copiei în Google Drive (mini-faza `copii-si-email`): când e o problemă și cum o schimbă evenimentele trimise de
 * `drive.sh` și de scripturile de restaurare și actualizare. Funcții pure, cu ceasul dat ca parametru.
 */
import { describe, expect, it } from "vitest";
import {
  applyDriveEvent,
  evaluateDrive,
  isDriveProblem,
  type DriveEvent,
  type DriveState,
} from "./drive-status";

const NOW = new Date("2031-03-10T12:00:00.000Z");
const hoursAgo = (n: number): string => new Date(NOW.getTime() - n * 3_600_000).toISOString();
const GB = 1024 ** 3;

const state = (over: Partial<DriveState> = {}): DriveState => ({
  configured: true,
  since: hoursAgo(1000),
  lastSuccessAt: hoursAgo(9),
  lastFailureAt: "",
  totalBytes: 15 * GB,
  freeBytes: 9 * GB,
  ...over,
});

const health = (value: DriveState | null) => evaluateDrive(value, NOW).health;
const apply = (
  value: DriveState | null,
  event: DriveEvent,
  options: { alertActive?: boolean; now?: Date } = {},
) =>
  applyDriveEvent(value, event, {
    now: options.now ?? NOW,
    alertActive: options.alertActive ?? false,
  });

describe("evaluateDrive", () => {
  it("fără configurare (sau deconectat) nu există nicio problemă", () => {
    expect(health(null)).toBe("not_configured");
    expect(health(state({ configured: false, lastFailureAt: hoursAgo(1) }))).toBe("not_configured");
  });

  it("la zi; în așteptare până la prima trimitere", () => {
    expect(health(state())).toBe("ok");
    expect(health(state({ lastSuccessAt: "", since: hoursAgo(2) }))).toBe("pending");
  });

  it("ultima trimitere eșuată", () => {
    expect(health(state({ lastFailureAt: hoursAgo(1) }))).toBe("failed");
    expect(health(state({ lastFailureAt: hoursAgo(20) }))).toBe("ok");
  });

  it("peste 36 de ore fără nicio copie ajunsă", () => {
    expect(health(state({ lastSuccessAt: hoursAgo(36) }))).toBe("ok");
    expect(health(state({ lastSuccessAt: hoursAgo(37) }))).toBe("overdue");
    expect(health(state({ lastSuccessAt: "", since: hoursAgo(37) }))).toBe("overdue");
  });

  it("spațiu aproape plin: sub 10% liber; necunoscut nu e problemă", () => {
    expect(health(state({ freeBytes: 1.6 * GB }))).toBe("ok");
    expect(health(state({ freeBytes: 1.4 * GB }))).toBe("space_low");
    expect(health(state({ freeBytes: 0 }))).toBe("space_low");
    expect(health(state({ freeBytes: -1 }))).toBe("ok");
    expect(health(state({ totalBytes: -1, freeBytes: 0 }))).toBe("ok");
  });

  it("un eșec sau o întârziere se spun înaintea spațiului", () => {
    expect(health(state({ freeBytes: 0, lastFailureAt: hoursAgo(1) }))).toBe("failed");
    expect(health(state({ freeBytes: 0, lastSuccessAt: hoursAgo(50) }))).toBe("overdue");
  });

  it("problemele sunt eșecul, întârzierea și spațiul", () => {
    expect(
      (["not_configured", "pending", "ok", "failed", "overdue", "space_low"] as const).filter(
        isDriveProblem,
      ),
    ).toEqual(["failed", "overdue", "space_low"]);
  });
});

describe("applyDriveEvent", () => {
  it("conectare: pornește fereastra de acum; o reconectare nu ascunde o problemă", () => {
    const first = apply(null, { type: "configured" });
    expect(first).toMatchObject({ configured: true, since: NOW.toISOString() });
    expect(evaluateDrive(first, NOW).health).toBe("pending");
    const failing = state({ lastFailureAt: hoursAgo(1) });
    expect(apply(failing, { type: "configured" })).toEqual(failing);
  });

  it("reușită cu spațiul contului, apoi fără să se știe", () => {
    expect(apply(null, { type: "success", totalBytes: 10, freeBytes: 5 })).toMatchObject({
      configured: true,
      lastSuccessAt: NOW.toISOString(),
      totalBytes: 10,
      freeBytes: 5,
    });
    expect(apply(state(), { type: "success" })).toMatchObject({ totalBytes: -1, freeBytes: -1 });
  });

  it("deconectare", () => {
    expect(apply(state(), { type: "removed" })).toMatchObject({ configured: false });
  });

  it("restaurare: contează dacă ACEST server are Drive conectat", () => {
    const failing = state({ lastFailureAt: hoursAgo(1), lastSuccessAt: hoursAgo(100) });
    expect(evaluateDrive(apply(failing, { type: "restored", configured: false }), NOW).health).toBe(
      "not_configured",
    );
    const restored = apply(failing, { type: "restored", configured: true });
    expect(restored).toMatchObject({ since: NOW.toISOString(), lastFailureAt: "" });
    expect(evaluateDrive(restored, NOW).health).toBe("pending");
    expect(apply(null, { type: "restored", configured: false })).toBeNull();
  });

  it("actualizare: nu creează o alarmă și nu ascunde una deschisă", () => {
    const started = new Date(NOW.getTime() - 600_000);
    const late = state({ lastSuccessAt: hoursAgo(40) });
    const after = apply(late, { type: "after_update", startedAt: started });
    expect(evaluateDrive(after, NOW).health).toBe("pending");
    expect(
      apply(late, { type: "after_update", startedAt: started }, { alertActive: true }),
    ).toEqual(late);
    expect(apply(null, { type: "after_update", startedAt: started })).toBeNull();
    const removed = state({ configured: false });
    expect(apply(removed, { type: "after_update", startedAt: started })).toEqual(removed);
  });
});
