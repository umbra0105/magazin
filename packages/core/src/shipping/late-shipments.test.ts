import { describe, expect, it } from "vitest";
import {
  completedWorkdaysSince,
  isPastLateThreshold,
  lateDedupKey,
  lateNotificationOf,
  lateStartOf,
  pickupStartedAt,
} from "./late-shipments";

/**
 * Colete întârziate (Faza 20a): definiția și calendarul. Ceasul NU se citește: fiecare moment e o intrare explicită a unei
 * funcții pure. Regula la limită e cea a rezervărilor (`addWorkdaysEndOfDay`): termenul e SFÂRȘITUL (23:59:59.999, ora
 * magazinului) celei de-a N-a zile lucrătoare după ziua de start (ziua de start nu se numără); coletul e întârziat de la prima
 * clipă de după termen.
 */
const BUCHAREST = "Europe/Bucharest";
// 2030-06-17 este luni (vară: UTC+3). Datele sunt calendar explicit, nu «acum».
const MON_10_LOCAL = new Date("2030-06-17T07:00:00.000Z");
const endOfLocalDay = (isoDay: string, offsetHours: number): Date =>
  new Date(Date.parse(`${isoDay}T23:59:59.999Z`) - offsetHours * 3_600_000);
const startOfLocalDay = (isoDay: string, offsetHours: number): Date =>
  new Date(Date.parse(`${isoDay}T00:00:00.000Z`) - offsetHours * 3_600_000);

describe("pragul, ziua exactă a pragului (regula rezervărilor)", () => {
  it("luni + 3 zile lucrătoare: termenul e joi 23:59:59.999; vineri 00:00 e întârziat", () => {
    const deadline = endOfLocalDay("2030-06-20", 3);
    expect(isPastLateThreshold(MON_10_LOCAL, deadline, 3, BUCHAREST)).toBe(false);
    expect(isPastLateThreshold(MON_10_LOCAL, new Date(deadline.getTime() + 1), 3, BUCHAREST)).toBe(
      true,
    );
    expect(isPastLateThreshold(MON_10_LOCAL, startOfLocalDay("2030-06-21", 3), 3, BUCHAREST)).toBe(
      true,
    );
  });

  it("ziua de start nu se numără: în aceeași zi și în ziua următoare nu e întârziat, la pragul 1", () => {
    expect(isPastLateThreshold(MON_10_LOCAL, endOfLocalDay("2030-06-17", 3), 1, BUCHAREST)).toBe(
      false,
    );
    expect(isPastLateThreshold(MON_10_LOCAL, endOfLocalDay("2030-06-18", 3), 1, BUCHAREST)).toBe(
      false,
    );
    expect(isPastLateThreshold(MON_10_LOCAL, startOfLocalDay("2030-06-19", 3), 1, BUCHAREST)).toBe(
      true,
    );
  });

  it("vineri: weekendul nu se numără (vineri + 3 → miercurea următoare la 23:59:59.999)", () => {
    const friday = new Date("2030-06-21T09:00:00.000Z");
    const deadline = endOfLocalDay("2030-06-26", 3);
    expect(isPastLateThreshold(friday, deadline, 3, BUCHAREST)).toBe(false);
    expect(isPastLateThreshold(friday, new Date(deadline.getTime() + 1), 3, BUCHAREST)).toBe(true);
    // sâmbăta și duminica de după vineri nu sunt întârziere la prag 3
    expect(isPastLateThreshold(friday, new Date("2030-06-23T12:00:00.000Z"), 3, BUCHAREST)).toBe(
      false,
    );
  });

  it("sâmbătă ca zi de start: se numără de luni (sâmbăta și duminica nu sunt zile lucrătoare)", () => {
    const saturday = new Date("2030-06-22T09:00:00.000Z");
    const deadline = endOfLocalDay("2030-06-26", 3); // luni 24, marți 25, miercuri 26
    expect(isPastLateThreshold(saturday, deadline, 3, BUCHAREST)).toBe(false);
    expect(isPastLateThreshold(saturday, new Date(deadline.getTime() + 1), 3, BUCHAREST)).toBe(
      true,
    );
  });

  it("sărbătoarea legală din `regional.nonWorkingDates` nu se numără", () => {
    const off = ["2030-06-19"]; // miercuri liber
    // marți 18, joi 20, vineri 21 → termenul e vineri 21, nu joi 20
    expect(
      isPastLateThreshold(MON_10_LOCAL, endOfLocalDay("2030-06-20", 3), 3, BUCHAREST, off),
    ).toBe(false);
    expect(
      isPastLateThreshold(MON_10_LOCAL, endOfLocalDay("2030-06-21", 3), 3, BUCHAREST, off),
    ).toBe(false);
    expect(
      isPastLateThreshold(MON_10_LOCAL, startOfLocalDay("2030-06-22", 3), 3, BUCHAREST, off),
    ).toBe(true);
  });

  it("fusul magazinului, nu UTC: 00:30 marți ora locală e încă luni în UTC", () => {
    const tuesdayLocalMondayUtc = new Date("2030-06-17T21:30:00.000Z"); // marți 18, 00:30 la București
    // ziua de start e marți 18; la pragul 1 termenul e miercuri 19 23:59:59.999 local = 20:59:59.999Z
    expect(
      isPastLateThreshold(
        tuesdayLocalMondayUtc,
        new Date("2030-06-19T20:59:59.999Z"),
        1,
        BUCHAREST,
      ),
    ).toBe(false);
    expect(
      isPastLateThreshold(
        tuesdayLocalMondayUtc,
        new Date("2030-06-19T21:00:00.000Z"),
        1,
        BUCHAREST,
      ),
    ).toBe(true);
    // același moment, în UTC, ar fi avut ziua de start luni 17 și termenul marți 18
    expect(
      isPastLateThreshold(tuesdayLocalMondayUtc, new Date("2030-06-19T00:00:00.000Z"), 1, "UTC"),
    ).toBe(true);
  });

  it("schimbarea orei (octombrie, la ieșirea din ora de vară): termenul rămâne sfârșitul zilei LOCALE", () => {
    const friday = new Date("2030-10-25T09:00:00.000Z"); // vineri; ora trece la iarnă duminică 27
    const deadline = new Date("2030-10-28T21:59:59.999Z"); // luni 28 23:59:59.999 la UTC+2
    expect(isPastLateThreshold(friday, deadline, 1, BUCHAREST)).toBe(false);
    expect(isPastLateThreshold(friday, new Date(deadline.getTime() + 1), 1, BUCHAREST)).toBe(true);
  });

  it("schimbarea orei (martie, la intrarea în ora de vară)", () => {
    const friday = new Date("2030-03-29T09:00:00.000Z"); // vineri; ora trece la vară duminică 31
    const deadline = new Date("2030-04-01T20:59:59.999Z"); // luni 1 aprilie 23:59:59.999 la UTC+3
    expect(isPastLateThreshold(friday, deadline, 1, BUCHAREST)).toBe(false);
    expect(isPastLateThreshold(friday, new Date(deadline.getTime() + 1), 1, BUCHAREST)).toBe(true);
  });

  it("pragul în afara 1–30 sau fracționar e respins, ca la rezervări", () => {
    expect(() => isPastLateThreshold(MON_10_LOCAL, MON_10_LOCAL, 0, BUCHAREST)).toThrow(RangeError);
    expect(() => isPastLateThreshold(MON_10_LOCAL, MON_10_LOCAL, 31, BUCHAREST)).toThrow(
      RangeError,
    );
    expect(() => isPastLateThreshold(MON_10_LOCAL, MON_10_LOCAL, 2.5, BUCHAREST)).toThrow(
      RangeError,
    );
  });

  it("o dată liberă greșită în calendar nu se ignoră în tăcere", () => {
    expect(() =>
      isPastLateThreshold(MON_10_LOCAL, MON_10_LOCAL, 3, BUCHAREST, ["2030-02-30"]),
    ).toThrow(RangeError);
  });
});

describe("zilele lucrătoare scurse (afișate în raport)", () => {
  it("numără zilele lucrătoare COMPLETE de după ziua de start", () => {
    expect(completedWorkdaysSince(MON_10_LOCAL, MON_10_LOCAL, BUCHAREST)).toBe(0);
    expect(completedWorkdaysSince(MON_10_LOCAL, endOfLocalDay("2030-06-18", 3), BUCHAREST)).toBe(0);
    expect(completedWorkdaysSince(MON_10_LOCAL, startOfLocalDay("2030-06-19", 3), BUCHAREST)).toBe(
      1,
    );
    expect(completedWorkdaysSince(MON_10_LOCAL, startOfLocalDay("2030-06-21", 3), BUCHAREST)).toBe(
      3,
    );
  });

  it("sare weekendul și sărbătorile, la fel ca pragul", () => {
    const friday = new Date("2030-06-21T09:00:00.000Z");
    expect(completedWorkdaysSince(friday, new Date("2030-06-24T12:00:00.000Z"), BUCHAREST)).toBe(0);
    expect(completedWorkdaysSince(friday, new Date("2030-06-25T12:00:00.000Z"), BUCHAREST)).toBe(1);
    expect(
      completedWorkdaysSince(friday, new Date("2030-06-25T12:00:00.000Z"), BUCHAREST, [
        "2030-06-24",
      ]),
    ).toBe(0);
  });

  it("e coerent cu pragul: întârziat exact când zilele scurse ajung la prag", () => {
    for (let hour = 0; hour < 24 * 9; hour += 5) {
      const now = new Date(MON_10_LOCAL.getTime() + hour * 3_600_000);
      for (const threshold of [1, 2, 3, 5]) {
        expect(isPastLateThreshold(MON_10_LOCAL, now, threshold, BUCHAREST)).toBe(
          completedWorkdaysSince(MON_10_LOCAL, now, BUCHAREST) >= threshold,
        );
      }
    }
  });

  it("un start în viitor nu dă zile negative", () => {
    expect(
      completedWorkdaysSince(new Date("2030-06-20T10:00:00.000Z"), MON_10_LOCAL, BUCHAREST),
    ).toBe(0);
  });
});

describe("momentul de ridicare, din evenimentele curierului", () => {
  const event = (code: string, label: string, iso: string) => ({
    code,
    label,
    occurredAt: new Date(iso),
  });

  it("wootPRO: codul 3 înseamnă «ridicat»; primul eveniment de ridicare câștigă", () => {
    const events = [
      event("1", "Înregistrat", "2030-06-17T08:00:00.000Z"),
      event("3", "Ridicat", "2030-06-18T08:00:00.000Z"),
      event("3", "Ridicat din nou", "2030-06-19T08:00:00.000Z"),
      event("7", "În tranzit", "2030-06-19T12:00:00.000Z"),
    ];
    expect(pickupStartedAt("wootpro", events)).toEqual(new Date("2030-06-18T08:00:00.000Z"));
  });

  it("Sameday: după eticheta «preluat» sau «ridicat»", () => {
    const events = [
      event("1", "AWB creat", "2030-06-17T08:00:00.000Z"),
      event("4", "Colet preluat de curier", "2030-06-18T09:00:00.000Z"),
    ];
    expect(pickupStartedAt("sameday", events)).toEqual(new Date("2030-06-18T09:00:00.000Z"));
  });

  it("DEMO: codul e numele stării", () => {
    expect(
      pickupStartedAt("demo", [event("picked_up", "Preluat (DEMO)", "2030-06-18T09:00:00.000Z")]),
    ).toEqual(new Date("2030-06-18T09:00:00.000Z"));
  });

  it("fără eveniment de ridicare, expediere manuală sau curier necunoscut: nimic (se cade pe data creării)", () => {
    expect(
      pickupStartedAt("wootpro", [event("1", "Înregistrat", "2030-06-17T08:00:00.000Z")]),
    ).toBeNull();
    expect(pickupStartedAt(null, [event("3", "Ridicat", "2030-06-18T08:00:00.000Z")])).toBeNull();
    expect(pickupStartedAt("necunoscut", [event("3", "x", "2030-06-18T08:00:00.000Z")])).toBeNull();
    expect(pickupStartedAt("wootpro", [])).toBeNull();
  });
});

describe("definiția: felul și ziua de start", () => {
  const created = new Date("2030-06-17T07:00:00.000Z");
  const pickedUpAt = new Date("2030-06-19T07:00:00.000Z");
  const base = { provider: "wootpro", kind: "outbound", cancelledAt: null, createdAt: created };

  it("«created» = neridicat, de la data creării", () => {
    expect(lateStartOf({ ...base, status: "created" }, [])).toEqual({
      kind: "not_picked_up",
      startedAt: created,
    });
  });

  it("«picked_up» și «in_transit» = nelivrat, de la primul eveniment de ridicare", () => {
    const events = [{ code: "3", label: "Ridicat", occurredAt: pickedUpAt }];
    for (const status of ["picked_up", "in_transit"]) {
      expect(lateStartOf({ ...base, status }, events)).toEqual({
        kind: "not_delivered",
        startedAt: pickedUpAt,
      });
    }
  });

  it("nelivrat fără eveniment de ridicare (expediere manuală): de la data creării", () => {
    expect(lateStartOf({ ...base, provider: null, status: "in_transit" }, [])).toEqual({
      kind: "not_delivered",
      startedAt: created,
    });
  });

  it("nu intră: livrată, întoarsă, anulată (stare sau `cancelledAt`), retur (`inbound`)", () => {
    expect(lateStartOf({ ...base, status: "delivered" }, [])).toBeNull();
    expect(lateStartOf({ ...base, status: "returned" }, [])).toBeNull();
    expect(lateStartOf({ ...base, status: "cancelled" }, [])).toBeNull();
    expect(lateStartOf({ ...base, status: "in_transit", cancelledAt: created }, [])).toBeNull();
    expect(lateStartOf({ ...base, status: "created", kind: "return" }, [])).toBeNull();
    expect(lateStartOf({ ...base, status: "created", kind: "return" }, [])).toBeNull();
  });
});

describe("notificarea internă: fără date personale", () => {
  const row = {
    shipmentId: "shp_1",
    orderId: "ord_1",
    orderNumber: "WEB-000123",
    kind: "not_delivered" as const,
  };

  it("cheia de deduplicare e pe expediere și fel", () => {
    expect(lateDedupKey(row)).toBe("shipment_late:shp_1:not_delivered");
    expect(lateDedupKey({ ...row, kind: "not_picked_up" })).toBe(
      "shipment_late:shp_1:not_picked_up",
    );
  });

  it("tip, permisiune, legătură spre comandă, context cu numărul comenzii și felul", () => {
    const notification = lateNotificationOf(row);
    expect(notification).toMatchObject({
      kind: "shipment_late",
      permission: "reports.read",
      href: "/admin/comenzi/ord_1",
      dedupKey: "shipment_late:shp_1:not_delivered",
      context: "Comanda WEB-000123 · Nelivrat peste prag",
    });
    expect(lateNotificationOf({ ...row, kind: "not_picked_up" }).context).toBe(
      "Comanda WEB-000123 · Neridicat peste prag",
    );
  });
});
