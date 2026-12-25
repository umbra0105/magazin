/**
 * Starea copiei zilnice programate (mini-faza `alerta-copie`): când e o problemă și cum o schimbă evenimentele trimise de
 * scripturile de pe server. Funcții pure, cu ceasul dat ca parametru.
 */
import { describe, expect, it } from "vitest";
import {
  applyBackupEvent,
  evaluateBackup,
  type BackupEvent,
  type BackupState,
} from "./backup-status";

const NOW = new Date("2031-03-10T12:00:00.000Z");
const hoursAgo = (n: number): string => new Date(NOW.getTime() - n * 3_600_000).toISOString();

const state = (over: Partial<BackupState> = {}): BackupState => ({
  scheduled: true,
  time: "03:17",
  since: hoursAgo(1000),
  lastSuccessAt: hoursAgo(9),
  lastFailureAt: "",
  ...over,
});

const health = (value: BackupState | null) => evaluateBackup(value, NOW).health;

const apply = (
  value: BackupState | null,
  event: BackupEvent,
  options: { alertActive?: boolean; now?: Date } = {},
) =>
  applyBackupEvent(value, event, {
    now: options.now ?? NOW,
    alertActive: options.alertActive ?? false,
  });

describe("evaluateBackup", () => {
  it("fără nicio programare anunțată (PC de dezvoltare): nu e configurată, nicio problemă", () => {
    expect(health(null)).toBe("not_configured");
    expect(evaluateBackup(null, NOW).lastSuccessAt).toBeNull();
  });

  it("programare scoasă: oprită, chiar dacă ultima copie e veche sau a eșuat", () => {
    const off = state({
      scheduled: false,
      lastSuccessAt: hoursAgo(500),
      lastFailureAt: hoursAgo(400),
    });
    expect(health(off)).toBe("off");
    expect(evaluateBackup(off, NOW).lastSuccessAt?.toISOString()).toBe(hoursAgo(500));
  });

  it("instalare nouă: primele 26 de ore fără nicio copie nu sunt o problemă", () => {
    expect(health(state({ since: hoursAgo(25), lastSuccessAt: "" }))).toBe("pending");
    expect(health(state({ since: hoursAgo(26), lastSuccessAt: "" }))).toBe("pending");
    expect(health(state({ since: hoursAgo(26.1), lastSuccessAt: "" }))).toBe("overdue");
  });

  it("o copie reușită în ultimele 26 de ore: în regulă; mai veche: întârziată (și cu cron oprit)", () => {
    expect(health(state({ lastSuccessAt: hoursAgo(25.9) }))).toBe("ok");
    expect(health(state({ lastSuccessAt: hoursAgo(26.1) }))).toBe("overdue");
  });

  it("fereastră repornită (restaurare, reprogramare) cu o reușită veche: «programată», nu «la zi»", () => {
    const restarted = state({ since: hoursAgo(1), lastSuccessAt: hoursAgo(30) });
    expect(health(restarted)).toBe("pending");
    expect(evaluateBackup(restarted, NOW).lastSuccessAt?.toISOString()).toBe(hoursAgo(30));
  });

  it("un eșec după ultima reușită e o problemă imediat, și la o instalare nouă", () => {
    expect(health(state({ lastSuccessAt: hoursAgo(9), lastFailureAt: hoursAgo(1) }))).toBe(
      "failed",
    );
    expect(
      health(state({ since: hoursAgo(2), lastSuccessAt: "", lastFailureAt: hoursAgo(1) })),
    ).toBe("failed");
  });

  it("un eșec urmat de o copie reușită nu mai e o problemă", () => {
    expect(health(state({ lastSuccessAt: hoursAgo(1), lastFailureAt: hoursAgo(5) }))).toBe("ok");
  });
});

describe("applyBackupEvent: evenimentele de pe server", () => {
  it("prima programare pornește fereastra de 26 de ore de acum", () => {
    const next = apply(null, { type: "scheduled", time: "02:40" });
    expect(next).toEqual({
      scheduled: true,
      time: "02:40",
      since: NOW.toISOString(),
      lastSuccessAt: "",
      lastFailureAt: "",
    });
    expect(health(next)).toBe("pending");
  });

  it("schimbarea orei nu ascunde o problemă existentă", () => {
    const late = state({ lastSuccessAt: hoursAgo(40) });
    const failed = state({ lastFailureAt: hoursAgo(1) });
    expect(health(apply(late, { type: "scheduled", time: "05:00" }))).toBe("overdue");
    expect(health(apply(failed, { type: "scheduled", time: "05:00" }))).toBe("failed");
    expect(apply(late, { type: "scheduled", time: "05:00" })?.time).toBe("05:00");
  });

  it("scoatere, apoi programare din nou: fereastră nouă, eșecul vechi uitat, ultima reușită păstrată", () => {
    const removed = apply(state({ lastFailureAt: hoursAgo(1) }), { type: "unscheduled" });
    expect(health(removed)).toBe("off");
    const again = apply(removed, { type: "scheduled", time: "03:17" });
    expect(health(again)).toBe("ok");
    expect(again?.lastFailureAt).toBe("");
    expect(again?.since).toBe(NOW.toISOString());
  });

  it("o copie reușită închide problema", () => {
    const next = apply(state({ lastSuccessAt: hoursAgo(40), lastFailureAt: hoursAgo(2) }), {
      type: "success",
    });
    expect(next?.lastSuccessAt).toBe(NOW.toISOString());
    expect(health(next)).toBe("ok");
  });

  it("o copie eșuată e o problemă; o copie programată dovedește programarea", () => {
    const next = apply(null, { type: "failed" });
    expect(next?.scheduled).toBe(true);
    expect(health(next)).toBe("failed");
  });

  it("după actualizare: un eșec din timpul ei nu alarmează, iar fereastra de 26 de ore repornește", () => {
    const during = state({ lastSuccessAt: hoursAgo(25), lastFailureAt: hoursAgo(0.2) });
    const next = apply(during, {
      type: "after_update",
      startedAt: new Date(NOW.getTime() - 3_600_000),
    });
    expect(health(next)).toBe("ok");
    expect(next?.since).toBe(NOW.toISOString());
    expect(next?.lastFailureAt).toBe("");
  });

  it("după actualizare: un eșec de dinaintea ei rămâne", () => {
    const before = state({ lastFailureAt: hoursAgo(5) });
    const next = apply(before, {
      type: "after_update",
      startedAt: new Date(NOW.getTime() - 3_600_000),
    });
    expect(health(next)).toBe("failed");
  });

  it("după actualizare: un avertisment deja activ nu dispare", () => {
    const late = state({ lastSuccessAt: hoursAgo(80) });
    const next = apply(
      late,
      { type: "after_update", startedAt: new Date(NOW.getTime() - 3_600_000) },
      { alertActive: true },
    );
    expect(next).toEqual(late);
  });

  it("după actualizare pe un magazin fără copie programată: nimic", () => {
    const event: BackupEvent = { type: "after_update", startedAt: NOW };
    expect(apply(null, event)).toBeNull();
    const off = state({ scheduled: false });
    expect(apply(off, event)).toEqual(off);
  });

  it("după restaurare, cu programare pe acest server: nicio alarmă din datele vechi ale copiei", () => {
    const old = state({ lastSuccessAt: hoursAgo(300), lastFailureAt: hoursAgo(200) });
    const next = apply(old, { type: "restored", scheduled: true, time: "04:00" });
    // nicio problemă, dar nici «la zi»: ultima reușită e de acum 300 de ore
    expect(health(next)).toBe("pending");
    expect(next).toMatchObject({ time: "04:00", since: NOW.toISOString(), lastFailureAt: "" });
    const later = new Date(NOW.getTime() + 27 * 3_600_000);
    expect(evaluateBackup(next, later).health).toBe("overdue");
  });

  it("după restaurare pe un server fără programare: oprită", () => {
    expect(health(apply(state(), { type: "restored", scheduled: false }))).toBe("off");
  });
});
