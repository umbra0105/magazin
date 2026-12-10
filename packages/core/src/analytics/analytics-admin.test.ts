import { describe, expect, it } from "vitest";
import { ForbiddenError, UnauthenticatedError } from "@ecom/shared";
import { roleSubject } from "../test-utils/cms-fixtures";
import { AnalyticsAdminService } from "./analytics-admin";

/**
 * Faza 17d, setarea ID-ului de măsurare GA4: `marketing.read` citește, `marketing.manage` scrie (verificat în serviciu), valoarea se
 * validează cu schema din registru, nu se scrie ce nu s-a schimbat. Scrierea trece prin `updateSetting` (care o auditează).
 */
const owner = roleSubject("owner");
const manager = roleSubject("manager");
const reader = roleSubject("manager", ["admin.access", "marketing.read"]);
const denied = ["support", "warehouse", "editor", "accountant"].map(
  (role) => [role, roleSubject(role)] as const,
);

function world(initial: string | null = null, flag = true) {
  const written: [string, unknown][] = [];
  let id = initial;
  const service = new AnalyticsAdminService({
    readMeasurementId: async () => id,
    isEnabled: async () => flag,
    updateSetting: async (key, value) => {
      written.push([key, value]);
      id = value as string | null;
    },
  });
  return { service, written };
}

describe("citire", () => {
  it("starea: ID-ul și dacă funcția e pornită; cu ID gol, «nu se încarcă nimic»", async () => {
    expect(await world("G-ABC123DEF4").service.status(reader)).toEqual({
      measurementId: "G-ABC123DEF4",
      enabled: true,
      loads: true,
    });
    expect(await world(null).service.status(reader)).toEqual({
      measurementId: null,
      enabled: true,
      loads: false,
    });
    expect((await world("G-ABC123DEF4", false).service.status(reader)).loads).toBe(false);
  });

  it.each(denied)("rolul %s nu citește", async (_role, subject) => {
    await expect(world().service.status(subject)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("fără utilizator: neautentificat", async () => {
    await expect(world().service.status(null)).rejects.toBeInstanceOf(UnauthenticatedError);
  });
});

describe("scriere", () => {
  it("Owner și Manager salvează un ID valid, o singură dată; același ID nu se rescrie", async () => {
    for (const subject of [owner, manager]) {
      const { service, written } = world();
      expect(await service.saveMeasurementId(subject, "  G-ABC123DEF4 ")).toEqual({ ok: true });
      expect(written).toEqual([["analytics.measurementId", "G-ABC123DEF4"]]);
      expect(await service.saveMeasurementId(subject, "G-ABC123DEF4")).toEqual({ ok: true });
      expect(written).toHaveLength(1);
    }
  });

  it("gol sau doar spații: șterge ID-ul (nu se mai încarcă nimic)", async () => {
    const { service, written } = world("G-ABC123DEF4");
    expect(await service.saveMeasurementId(owner, "   ")).toEqual({ ok: true });
    expect(written).toEqual([["analytics.measurementId", null]]);
  });

  it.each([
    "UA-12345-1",
    "g-abc123def4",
    "G-ABC 123",
    'G-ABC123DEF4";alert(1)//',
    "G-<script>",
    "G-1234567",
  ])("ID invalid «%s»: refuzat, nimic scris", async (bad) => {
    const { service, written } = world();
    const result = await service.saveMeasurementId(owner, bad);
    expect(result.ok).toBe(false);
    expect(written).toEqual([]);
  });

  it("cine are doar marketing.read nu poate scrie; ceilalți nici atât", async () => {
    const { service, written } = world();
    await expect(service.saveMeasurementId(reader, "G-ABC123DEF4")).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    for (const [, subject] of denied) {
      await expect(service.saveMeasurementId(subject, "G-ABC123DEF4")).rejects.toBeInstanceOf(
        ForbiddenError,
      );
    }
    await expect(service.saveMeasurementId(null, "G-ABC123DEF4")).rejects.toBeInstanceOf(
      UnauthenticatedError,
    );
    expect(written).toEqual([]);
  });
});
