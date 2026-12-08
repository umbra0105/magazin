import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { ForbiddenError, ValidationError } from "@ecom/shared";
import { AuditService } from "../audit/audit-service";
import { DEFAULT_ROLES } from "../rbac/catalog";
import { roleSubject } from "../test-utils/cms-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { DiscountAdminService, type DiscountInput } from "./discount-admin";
import { DISCOUNT_ALPHABET, DISCOUNT_RANDOM_LENGTH } from "./discount-codes";

/**
 * Administrarea cupoanelor (Faza 17a), pe Postgres real, în tranzacție anulată: drepturile se verifică în serviciu, jurnalul
 * nu primește niciodată codul, generatorul dă coduri unice. Fără date de seed; ceasul e injectat.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const NOW = new Date("2030-06-15T12:00:00.000Z");
const owner = roleSubject("owner");
const reader = roleSubject("support", ["admin.access", "discounts.read"]);
const uid = () => randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase();

interface World {
  tx: TestTx;
  service: DiscountAdminService;
  audit: MemoryAudit;
}

const run = (fn: (w: World) => Promise<void>, maxBatch = 50) =>
  inRolledBackTransaction(db, async (tx) => {
    const audit = new MemoryAudit();
    const service = new DiscountAdminService({
      db: tx,
      audit: new AuditService(audit),
      getTimeZone: async () => "Europe/Bucharest",
      getMaxBatchSize: async () => maxBatch,
      now: () => NOW,
    });
    await fn({ tx, service, audit });
  });

const input = (over: Partial<DiscountInput> = {}): DiscountInput => ({
  name: "Reducere de vară",
  code: `VARA${uid()}`,
  type: "percent",
  percentBps: 1_000,
  amountMinor: null,
  maxDiscountMinor: null,
  minSubtotalMinor: null,
  excludedProductIds: [],
  excludedCategoryIds: [],
  customerGroupIds: [],
  notForDiscountedGroups: false,
  firstOrderOnly: false,
  usageLimit: null,
  usageLimitPerCustomer: null,
  startsAt: "",
  endsAt: "",
  freeShippingClasses: [],
  maxShippingMinor: null,
  isActive: true,
  ...over,
});

const issues = async (promise: Promise<unknown>): Promise<string[]> => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ValidationError);
  return ((error as ValidationError).details as { issues: { path: string }[] }).issues.map(
    (i) => i.path,
  );
};

/** O utilizare a cuponului, pe o comandă proprie. */
async function use(tx: TestTx, discountId: string, over: Record<string, unknown> = {}) {
  const channel = await tx.salesChannel.create({
    data: { code: `t_${uid().toLowerCase()}`, name: "Canal" },
  });
  const order = await tx.order.create({
    data: {
      number: `T-${uid()}`,
      channelId: channel.id,
      email: "client@exemplu.test",
      phone: "0722000000",
      subtotalMinor: 10_000,
      shippingMinor: 0,
      taxMinor: 1_736,
      totalMinor: 10_000,
      taxRateBps: 2100,
      shippingMethodCode: "courier",
      shippingSnapshot: {},
      paymentMethod: "cod",
      termsAcceptedAt: NOW,
      termsConsentText: "t",
      termsConsentVersion: "t",
      idempotencyKey: randomUUID(),
    },
  });
  await tx.discountUsage.create({
    data: {
      discountId,
      orderId: order.id,
      customerKey: "client@exemplu.test",
      code: "X",
      type: "free_shipping",
      shippingDiscountMinor: 1_500,
      discountMinor: 0,
      ...over,
    },
  });
}

describe("drepturile se verifică în serviciu", () => {
  const writers = ["owner", "admin", "manager"];

  it("scrierile cer discounts.write: doar Owner, Admin și Manager", async () => {
    await run(async ({ service }) => {
      const { id } = await service.create(owner, input());
      // și un rol propriu care doar citește: rolurile implicite au ori ambele drepturi, ori niciunul
      for (const subject of [...DEFAULT_ROLES.map((r) => roleSubject(r.key)), reader]) {
        const role = { key: subject.roles[0] ?? "" };
        if (subject !== reader && writers.includes(role.key)) continue;
        for (const write of [
          () => service.create(subject, input()),
          () => service.update(subject, id, input()),
          () => service.setActive(subject, id, false),
          () => service.duplicate(subject, id),
          () => service.delete(subject, id),
          () => service.generate(subject, { ...input({ code: "" }), prefix: "", count: 2 }),
          () => service.exportBatch(subject, "lot"),
        ]) {
          await expect(write(), role.key).rejects.toBeInstanceOf(ForbiddenError);
        }
      }
    });
  });

  it("citirea cere discounts.read; cine doar citește nu poate scrie", async () => {
    await run(async ({ service }) => {
      const { id } = await service.create(owner, input());
      await expect(service.get(reader, id)).resolves.toMatchObject({ id });
      await expect(service.list(reader, {})).resolves.toBeDefined();
      await expect(service.statistics(reader)).resolves.toBeDefined();
      await expect(service.setActive(reader, id, false)).rejects.toBeInstanceOf(ForbiddenError);
      const outsider = roleSubject("editor", ["admin.access"]);
      for (const read of [
        () => service.get(outsider, id),
        () => service.list(outsider, {}),
        () => service.statistics(outsider),
      ]) {
        await expect(read()).rejects.toBeInstanceOf(ForbiddenError);
      }
      await expect(service.list(null, {})).rejects.toBeDefined();
    });
  });
});

describe("crearea și modificarea", () => {
  it("normalizează codul, păstrează datele în ora magazinului și scrie jurnalul FĂRĂ cod", async () => {
    await run(async ({ service, audit, tx }) => {
      const code = `Santinela${uid()}`;
      const { id } = await service.create(
        owner,
        input({ code: ` ${code} `, startsAt: "01.07.2030 08:00", endsAt: "01.08.2030 08:00" }),
      );
      const row = await tx.discount.findUniqueOrThrow({ where: { id } });
      expect(row.code).toBe(code.toUpperCase());
      expect(row.startsAt?.toISOString()).toBe("2030-07-01T05:00:00.000Z");
      expect(row.createdById).toBe(owner.userId);
      await service.update(owner, id, input({ code, percentBps: 2_000 }));
      await service.setActive(owner, id, false);
      const copy = await service.duplicate(owner, id);
      await service.delete(owner, copy.id);
      expect(audit.rows.map((e) => e.action)).toEqual([
        "discount.create",
        "discount.update",
        "discount.deactivate",
        "discount.create",
        "discount.delete",
      ]);
      const written = JSON.stringify(audit.rows).toUpperCase();
      expect(written).not.toContain(code.toUpperCase());
      const copied = await tx.discount.findFirst({ where: { id: copy.id } });
      expect(copied).toBeNull();
    });
  });

  it("fără cod scris, se generează unul fără caractere ambigue", async () => {
    await run(async ({ service, tx }) => {
      const { id } = await service.create(owner, input({ code: "" }));
      const { code } = await tx.discount.findUniqueOrThrow({ where: { id } });
      expect(code).toHaveLength(DISCOUNT_RANDOM_LENGTH);
      expect([...code].every((c) => DISCOUNT_ALPHABET.includes(c))).toBe(true);
    });
  });

  it("problemele ajung fiecare la câmpul ei", async () => {
    await run(async ({ service }) => {
      expect(await issues(service.create(owner, input({ name: " " })))).toEqual(["name"]);
      expect(await issues(service.create(owner, input({ percentBps: null })))).toEqual([
        "percentBps",
      ]);
      expect(
        await issues(
          service.create(owner, input({ type: "fixed", percentBps: null, amountMinor: null })),
        ),
      ).toEqual(["amountMinor"]);
      expect(
        await issues(
          service.create(owner, input({ startsAt: "mâine", endsAt: "01.01.2031 00:00" })),
        ),
      ).toEqual(["startsAt"]);
      expect(
        await issues(
          service.create(
            owner,
            input({ startsAt: "02.01.2031 00:00", endsAt: "01.01.2031 00:00" }),
          ),
        ),
      ).toEqual(["endsAt"]);
      expect(await issues(service.create(owner, input({ code: "a b!" })))).toEqual(["code"]);
    });
  });

  it("un cod folosit de alt cupon e refuzat la câmpul codului", async () => {
    await run(async ({ service }) => {
      const code = `DUBLU${uid()}`;
      await service.create(owner, input({ code }));
      expect(await issues(service.create(owner, input({ code: code.toLowerCase() })))).toEqual([
        "code",
      ]);
    });
  });

  it("câmpurile care nu privesc tipul ales se golesc", async () => {
    await run(async ({ service, tx }) => {
      const { id } = await service.create(
        owner,
        input({
          type: "free_shipping",
          percentBps: 500,
          amountMinor: 100,
          maxDiscountMinor: 100,
          maxShippingMinor: 2_000,
          freeShippingClasses: ["standard"],
        }),
      );
      expect(await tx.discount.findUniqueOrThrow({ where: { id } })).toMatchObject({
        percentBps: null,
        amountMinor: null,
        maxDiscountMinor: null,
        maxShippingMinor: 2_000,
      });
    });
  });

  it("un cupon folosit nu se șterge, doar se dezactivează", async () => {
    await run(async ({ service, tx }) => {
      const { id } = await service.create(owner, input());
      await use(tx, id);
      await expect(service.delete(owner, id)).rejects.toMatchObject({ code: "DISCOUNT_USED" });
      await service.setActive(owner, id, false);
    });
  });
});

describe("lista, starea calculată și cifrele", () => {
  it("starea vine din date: oprit, expirat, epuizat, programat, activ", async () => {
    await run(async ({ service, tx }) => {
      const name = `Stare ${uid()}`;
      const make = async (over: Partial<DiscountInput>) =>
        (await service.create(owner, input({ name, ...over }))).id;
      const active = await make({});
      const stopped = await make({ isActive: false });
      const expired = await make({ endsAt: "01.01.2030 00:00" });
      const scheduled = await make({ startsAt: "01.01.2031 00:00" });
      const exhausted = await make({ usageLimit: 1 });
      await use(tx, exhausted);
      const all = await service.list(owner, { q: name });
      expect(Object.fromEntries(all.items.map((i) => [i.id, i.status]))).toEqual({
        [active]: "active",
        [stopped]: "stopped",
        [expired]: "expired",
        [scheduled]: "scheduled",
        [exhausted]: "exhausted",
      });
      expect(all.total).toBe(5);
      const only = await service.list(owner, { q: name, status: "exhausted" });
      expect(only.items.map((i) => i.id)).toEqual([exhausted]);
    });
  });

  it("căutarea merge după nume și după cod", async () => {
    await run(async ({ service }) => {
      const code = `CAUT${uid()}`;
      const { id } = await service.create(owner, input({ code }));
      expect((await service.list(owner, { q: code.toLowerCase() })).items.map((i) => i.id)).toEqual(
        [id],
      );
    });
  });

  it("cifrele se numără din utilizări: active, eliberate, reducerile date și vânzările cu cod", async () => {
    await run(async ({ service, tx }) => {
      const { id } = await service.create(owner, input());
      await use(tx, id);
      await use(tx, id);
      await use(tx, id, { status: "released", releasedAt: NOW });
      expect(await service.statistics(owner, id)).toEqual({
        activeUsages: 2,
        releasedUsages: 1,
        discountMinor: 3_000,
        salesMinor: 20_000,
        orders: 2,
      });
    });
  });
});

describe("generatorul de coduri în masă", () => {
  it("dă coduri unice, cu prefix, câte o folosire fiecare, și le exportă doar pe ale lotului", async () => {
    await run(async ({ service, tx, audit }) => {
      const batch = await service.generate(owner, {
        ...input({ code: "", name: "Lot toamnă" }),
        prefix: "toamna",
        count: 20,
      });
      const rows = await tx.discount.findMany({ where: { batchId: batch.batchId } });
      expect(rows).toHaveLength(20);
      expect(new Set(rows.map((r) => r.code)).size).toBe(20);
      expect(rows.every((r) => r.code.startsWith("TOAMNA-") && r.usageLimit === 1)).toBe(true);

      const csv = await service.exportBatch(owner, batch.batchId);
      expect(csv.rows[0]).toEqual([
        "Cod",
        "Nume",
        "Folosiri permise",
        "Valabil de la",
        "Valabil până la",
      ]);
      expect(
        csv.rows
          .slice(1)
          .map((r) => r[0])
          .sort(),
      ).toEqual(rows.map((r) => r.code).sort());
      expect(audit.rows.map((e) => e.action)).toEqual(["discount.generate", "discount.export"]);
      const written = JSON.stringify(audit.rows);
      for (const row of rows) expect(written).not.toContain(row.code);
    });
  });

  it("respectă maximul din setare și cere un prefix valid", async () => {
    await run(async ({ service }) => {
      const base = { ...input({ code: "" }), prefix: "" };
      expect(await issues(service.generate(owner, { ...base, count: 6 }))).toEqual(["count"]);
      expect(await issues(service.generate(owner, { ...base, count: 0 }))).toEqual(["count"]);
      expect(await issues(service.generate(owner, { ...base, count: 2, prefix: "a b" }))).toEqual([
        "prefix",
      ]);
    }, 5);
  });

  it("un lot inexistent nu se exportă", async () => {
    await run(async ({ service }) => {
      await expect(service.exportBatch(owner, "nu-exista")).rejects.toMatchObject({
        code: "DISCOUNT_NOT_FOUND",
      });
    });
  });
});
