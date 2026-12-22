import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { DEFAULT_ROLES } from "../rbac/catalog";
import type { PermissionSubject } from "../rbac/can";
import { addCalendarDays, startOfLocalDay } from "../reports/period";
import { inRolledBackTransaction as rolledBack, type TestTx } from "../test-utils/rollback";
import { AUDIT_JOURNAL_PAGE_SIZE, AuditQueryService } from "./audit-query";

/**
 * Ecranul jurnalului (Faza 20c): citire cu `audit.read` verificat în serviciu, filtre, pagini și mascare la citire.
 * Rândurile se scriu în tranzacții anulate, cu autori unici: jurnalul bazei de test poate avea deja alte rânduri.
 */
const db = getDb();
const inTx = <T>(fn: (tx: TestTx) => Promise<T>) => rolledBack(db, fn);
const ZONE = "Europe/Bucharest";
const unique = () => `jurnal-${Math.random().toString(36).slice(2, 10)}@magazin.test`;

const subject = (roleKey: string): PermissionSubject => {
  const role = DEFAULT_ROLES.find((r) => r.key === roleKey)!;
  return {
    userId: `u-${roleKey}`,
    email: `${roleKey}@magazin.test`,
    roles: [roleKey],
    permissions: new Set(role.permissions),
  };
};
const owner = () => ({ ...subject("owner"), roles: ["owner"] });

/** Ziua locală de acum `daysAgo` zile. */
const localDay = (daysAgo: number): string =>
  addCalendarDays(
    new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date()),
    -daysAgo,
  );

async function add(
  tx: TestTx,
  row: {
    actorLabel: string;
    action?: string;
    entity?: string;
    entityId?: string;
    outcome?: string;
    createdAt?: Date;
    before?: object;
    after?: object;
  },
): Promise<string> {
  const created = await tx.auditLog.create({
    data: {
      actorId: null,
      action: "product.update",
      entity: "product",
      ...row,
    },
    select: { id: true },
  });
  return created.id;
}

afterAll(async () => {
  await db.$disconnect();
});

describe("permisiunea, în serviciu", () => {
  it("fără `audit.read` nu se citește nimic", async () => {
    await inTx(async (tx) => {
      const service = new AuditQueryService(tx);
      const id = await add(tx, { actorLabel: unique() });
      const without = DEFAULT_ROLES.filter((r) => !r.permissions.includes("audit.read"));
      expect(without.length).toBeGreaterThan(0);
      for (const role of without.filter((r) => r.key !== "owner")) {
        await expect(service.search(subject(role.key), {}, ZONE), role.key).rejects.toMatchObject({
          code: "AUTH_FORBIDDEN",
        });
        await expect(service.detail(subject(role.key), id), role.key).rejects.toMatchObject({
          code: "AUTH_FORBIDDEN",
        });
      }
      await expect(service.search(null, {}, ZONE)).rejects.toMatchObject({
        code: "AUTH_UNAUTHENTICATED",
      });
      await expect(service.detail(null, id)).rejects.toMatchObject({
        code: "AUTH_UNAUTHENTICATED",
      });
    });
  });
});

describe("filtre și pagini", () => {
  it("cine, acțiunea (prefix), entitatea, id-ul și rezultatul", async () => {
    await inTx(async (tx) => {
      const service = new AuditQueryService(tx);
      const actor = unique();
      const update = await add(tx, { actorLabel: actor, entityId: "p1" });
      const remove = await add(tx, {
        actorLabel: actor,
        action: "product.delete",
        entityId: "p2",
        outcome: "denied",
      });
      const brand = await add(tx, { actorLabel: actor, action: "brand.update", entity: "brand" });
      const ids = async (filter: Record<string, string>) =>
        (await service.search(owner(), { actor, ...filter }, ZONE)).rows.map((r) => r.id).sort();

      expect(await ids({})).toEqual([update, remove, brand].sort());
      expect(await ids({ action: "product." })).toEqual([update, remove].sort());
      expect(await ids({ entity: "brand" })).toEqual([brand]);
      expect(await ids({ entityId: "p2" })).toEqual([remove]);
      expect(await ids({ outcome: "denied" })).toEqual([remove]);
      // o parte din adresă, fără deosebire de litere mari
      const part = actor.slice(0, 12).toUpperCase();
      expect((await service.search(owner(), { actor: part }, ZONE)).rows.length).toBe(3);
      // un rezultat necunoscut nu filtrează nimic
      expect(await ids({ outcome: "altceva" })).toHaveLength(3);
    });
  });

  it("intervalul de date e în zilele magazinului, cu ambele capete incluse", async () => {
    await inTx(async (tx) => {
      const service = new AuditQueryService(tx);
      const actor = unique();
      const day = localDay(10);
      const start = startOfLocalDay(day, ZONE).getTime();
      const before = await add(tx, { actorLabel: actor, createdAt: new Date(start - 60_000) });
      const first = await add(tx, { actorLabel: actor, createdAt: new Date(start + 60_000) });
      const nextDay = startOfLocalDay(addCalendarDays(day, 1), ZONE).getTime();
      const after = await add(tx, { actorLabel: actor, createdAt: new Date(nextDay + 60_000) });
      const ids = async (filter: Record<string, string>) =>
        (await service.search(owner(), { actor, ...filter }, ZONE)).rows.map((r) => r.id);

      expect(await ids({ from: day, to: day })).toEqual([first]);
      expect(await ids({ from: day })).toEqual([after, first]);
      expect(await ids({ to: day })).toEqual([first, before]);
      // o dată greșită se semnalează și nu întoarce nimic (nu «tot jurnalul»)
      const wrong = await service.search(owner(), { actor, from: "31.02.2026" }, ZONE);
      expect(wrong).toMatchObject({ invalidPeriod: true, rows: [] });
      const reversed = await service.search(owner(), { actor, from: day, to: localDay(20) }, ZONE);
      expect(reversed).toMatchObject({ invalidPeriod: true, rows: [] });
    });
  });

  it("pagini de dimensiune fixă, cele mai noi întâi", async () => {
    await inTx(async (tx) => {
      const service = new AuditQueryService(tx);
      const actor = unique();
      const now = Date.now();
      for (let i = 0; i <= AUDIT_JOURNAL_PAGE_SIZE; i++) {
        await add(tx, {
          actorLabel: actor,
          entityId: `e${i}`,
          createdAt: new Date(now - i * 1000),
        });
      }
      const one = await service.search(owner(), { actor }, ZONE);
      expect(one.rows).toHaveLength(AUDIT_JOURNAL_PAGE_SIZE);
      expect(one).toMatchObject({ page: 1, hasNext: true });
      expect(one.rows[0]?.entityId).toBe("e0");
      const two = await service.search(owner(), { actor, page: 2 }, ZONE);
      expect(two.rows.map((r) => r.entityId)).toEqual([`e${AUDIT_JOURNAL_PAGE_SIZE}`]);
      expect(two).toMatchObject({ page: 2, hasNext: false });
      // un număr de pagină aiurea e prima pagină
      for (const page of [0, -3, Number.NaN]) {
        expect((await service.search(owner(), { actor, page }, ZONE)).page).toBe(1);
      }
    });
  });
});

describe("mascarea la citire", () => {
  it("un secret scris cândva în clar nu ajunge pe ecran", async () => {
    await inTx(async (tx) => {
      const service = new AuditQueryService(tx);
      // scris direct, ocolind mascarea de la scriere (rând vechi sau o cale greșită viitoare)
      const id = await add(tx, {
        actorLabel: unique(),
        action: "voucher.create",
        entity: "voucher",
        before: { password: "parola-SECRET", code: "VOUCHER-SECRET" },
        after: {
          couponCode: "CUPON-SECRET",
          backupCodes: ["abcde-SECRET"],
          totp: "123456-SECRET",
          link: "https://magazin.test/x?token=SECRET",
          note: "https://magazin.test/resetare-parola?token=SECRET",
          uri: "otpauth://totp/x?secret=SECRET",
          header: "Bearer SECRET",
          nested: { list: [{ apiKey: "SECRET", name: "vizibil" }] },
          code: "VOUCHER-SECRET",
          status: "activ",
        },
      });
      const detail = await service.detail(owner(), id);
      const text = JSON.stringify(detail);
      expect(text).not.toContain("SECRET");
      expect(text).toContain("[ascuns]");
      expect(text).toContain("vizibil");
      expect(text).toContain("activ");
    });
  });

  it("`code` rămâne vizibil unde nu e un cod de reducere sau de voucher", async () => {
    await inTx(async (tx) => {
      const service = new AuditQueryService(tx);
      const id = await add(tx, {
        actorLabel: unique(),
        action: "warehouse.create",
        entity: "warehouse",
        after: { code: "principal", name: "Depozit" },
      });
      const detail = await service.detail(owner(), id);
      expect(detail?.fields).toContainEqual({
        field: "code",
        before: null,
        after: "principal",
        changed: true,
      });
    });
  });

  it("câmpurile «înainte» și «după», desfăcute, cu cele schimbate marcate", async () => {
    await inTx(async (tx) => {
      const service = new AuditQueryService(tx);
      const id = await add(tx, {
        actorLabel: unique(),
        before: { title: "Vechi", price: { minor: 100 }, tags: ["a"] },
        after: { title: "Nou", price: { minor: 100 }, tags: ["a", "b"], active: false },
      });
      const detail = await service.detail(owner(), id);
      expect(detail?.fields).toEqual([
        { field: "active", before: null, after: "false", changed: true },
        { field: "price.minor", before: "100", after: "100", changed: false },
        { field: "tags", before: '["a"]', after: '["a","b"]', changed: true },
        { field: "title", before: "Vechi", after: "Nou", changed: true },
      ]);
    });
  });

  it("un rând care nu există întoarce nimic", async () => {
    await inTx(async (tx) => {
      expect(await new AuditQueryService(tx).detail(owner(), "nu-exista")).toBeNull();
    });
  });
});
