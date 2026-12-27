import { randomUUID } from "node:crypto";
import { getDb } from "@ecom/db";
import { ValidationError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { MemoryCounterStore } from "../auth/counter-store";
import { INTERNAL_RECIPIENTS_SETTING } from "../email/order-email-triggers";
import { roleSubject } from "../test-utils/cms-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { createCustomer, createOrder, createProduct } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import {
  WITHDRAWAL_ACK_TEMPLATE,
  WITHDRAWAL_INTERNAL_TEMPLATE,
  WithdrawalService,
} from "./withdrawal-service";

/**
 * Funcția de retragere din contract (OUG 34/2014 art. 11^1), pe Postgres real, în tranzacție anulată: declarația se salvează
 * întotdeauna (comandă negăsită, termen depășit, excepție), răspunsul nu spune dacă o comandă există, emailurile merg prin
 * coadă, banii și stocul nu se mișcă, iar adminul o vede și o marchează cu drepturile de retur.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const DAY = 86_400_000;
const INTERNAL = "echipa@exemplu.test";

async function world(tx: TestTx) {
  await tx.withdrawalStatement.deleteMany({});
  await tx.emailDispatch.deleteMany({
    where: { template: { in: [WITHDRAWAL_ACK_TEMPLATE, WITHDRAWAL_INTERNAL_TEMPLATE] } },
  });
  await tx.setting.upsert({
    where: { key: INTERNAL_RECIPIENTS_SETTING },
    create: { key: INTERNAL_RECIPIENTS_SETTING, group: "email", value: [INTERNAL] },
    update: { value: [INTERNAL] },
  });
  const audit = new MemoryAudit();
  const clock = { now: new Date() };
  const service = new WithdrawalService({
    db: tx,
    audit: new AuditService(audit),
    counter: new MemoryCounterStore(),
    now: () => clock.now,
  });
  const customer = await createCustomer(tx);
  const product = await createProduct(tx);
  const order = async (
    over: { email?: string; deliveredAt?: Date; digital?: boolean; consent?: boolean } = {},
  ) => {
    const { id } = await createOrder(tx, {
      customerId: customer.id,
      email: over.email ?? "cumparator@exemplu.test",
      products: [{ variantId: product.variantId, digital: over.digital ?? false }],
      ...(over.deliveredAt && { deliveredAt: over.deliveredAt }),
    });
    if (over.consent) {
      await tx.order.update({
        where: { id },
        data: {
          digitalConsentAt: clock.now,
          digitalConsentText: "Renunț la retragere",
          digitalConsentVersion: "t",
        },
      });
    }
    return tx.order.findUniqueOrThrow({ where: { id } });
  };
  return {
    tx,
    audit,
    clock,
    service,
    order,
    manager: roleSubject("manager"),
    editor: roleSubject("editor"),
    reader: roleSubject("support", ["admin.access", "returns.view"]),
  };
}

type World = Awaited<ReturnType<typeof world>>;
const run = <T>(fn: (context: World) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => fn(await world(tx)));

const form = (over: Record<string, unknown> = {}) => ({
  name: "Ana Santinelă",
  orderRef: "T-nu-exista",
  email: "Cumparator@Exemplu.test",
  items: "",
  clientKey: randomUUID(),
  ...over,
});

const ip = { ip: "203.0.113.7" };

describe("declarația de retragere din vitrină", () => {
  it("se salvează cu data și ora, legată de comandă, și pleacă două emailuri prin coadă", () =>
    run(async ({ tx, service, order, clock }) => {
      const placed = await order();
      const result = await service.submit(
        form({ orderRef: ` #${placed.number.toLowerCase()} `, items: "Pompa de 15 mc" }),
        ip,
      );
      expect(result.outcome).toBe("accepted");
      const saved = await tx.withdrawalStatement.findFirstOrThrow();
      expect(saved).toMatchObject({
        name: "Ana Santinelă",
        email: "cumparator@exemplu.test",
        items: "Pompa de 15 mc",
        orderId: placed.id,
        orderMatch: "matched",
        deadline: "within",
        hasException: false,
        handledAt: null,
      });
      expect(saved.submittedAt).toEqual(clock.now);
      if (result.outcome !== "accepted") throw new Error("neacceptată");
      expect(result.number).toBe(saved.number);
      expect(result.submittedAt).toEqual(clock.now);
      const sent = await tx.emailDispatch.findMany({
        where: { template: { in: [WITHDRAWAL_ACK_TEMPLATE, WITHDRAWAL_INTERNAL_TEMPLATE] } },
      });
      expect(sent.map((d) => [d.template, d.recipient, d.audience])).toEqual(
        expect.arrayContaining([
          [WITHDRAWAL_ACK_TEMPLATE, "cumparator@exemplu.test", "customer"],
          [WITHDRAWAL_INTERNAL_TEMPLATE, INTERNAL, "internal"],
        ]),
      );
      // coada ține doar identificatorul, nu datele declarației
      for (const dispatch of sent) expect(dispatch.data).toEqual({ withdrawalId: saved.id });
      const events = await tx.orderEvent.findMany({ where: { orderId: placed.id } });
      expect(events.map((e) => e.type)).toContain("order.withdrawal_declared");
    }));

  it("nu mișcă banii, stocul sau stările comenzii", () =>
    run(async ({ tx, service, order }) => {
      const placed = await order({ deliveredAt: new Date(Date.now() - DAY) });
      const before = {
        refunds: await tx.refund.count(),
        movements: await tx.stockMovement.count(),
        returns: await tx.returnRequest.count(),
      };
      await service.submit(form({ orderRef: placed.number }), ip);
      const after = await tx.order.findUniqueOrThrow({ where: { id: placed.id } });
      expect([after.status, after.paymentStatus, after.fulfillmentStatus]).toEqual([
        placed.status,
        placed.paymentStatus,
        placed.fulfillmentStatus,
      ]);
      expect({
        refunds: await tx.refund.count(),
        movements: await tx.stockMovement.count(),
        returns: await tx.returnRequest.count(),
      }).toEqual(before);
    }));

  it("o comandă negăsită se înregistrează, se marchează și primește același răspuns", () =>
    run(async ({ tx, service, order }) => {
      const placed = await order();
      const found = await service.submit(form({ orderRef: placed.number }), ip);
      const missing = await service.submit(form({ orderRef: "999999" }), ip);
      expect(Object.keys(missing).sort()).toEqual(Object.keys(found).sort());
      expect(missing.outcome).toBe("accepted");
      const saved = await tx.withdrawalStatement.findFirstOrThrow({
        where: { orderRef: "999999" },
      });
      expect(saved).toMatchObject({ orderId: null, orderMatch: "not_found", deadline: "unknown" });
      expect(await tx.emailDispatch.count({ where: { template: WITHDRAWAL_ACK_TEMPLATE } })).toBe(
        2,
      );
    }));

  it("un email diferit de cel al comenzii se marchează, fără să-l spună cumpărătorului", () =>
    run(async ({ tx, service, order }) => {
      const placed = await order({ email: "altcineva@exemplu.test" });
      const result = await service.submit(form({ orderRef: placed.number }), ip);
      expect(result.outcome).toBe("accepted");
      const saved = await tx.withdrawalStatement.findFirstOrThrow();
      expect(saved).toMatchObject({ orderId: placed.id, orderMatch: "email_mismatch" });
    }));

  it("un termen depășit sau un produs exceptat se înregistrează și se marchează", () =>
    run(async ({ tx, service, order }) => {
      const late = await order({ deliveredAt: new Date(Date.now() - 40 * DAY) });
      const digital = await order({ digital: true, consent: true });
      await service.submit(form({ orderRef: late.number }), ip);
      await service.submit(form({ orderRef: digital.number }), ip);
      const rows = await tx.withdrawalStatement.findMany();
      expect(rows.find((r) => r.orderId === late.id)?.deadline).toBe("expired");
      expect(rows.find((r) => r.orderId === digital.id)?.hasException).toBe(true);
    }));

  it("un dublu-click păstrează o singură declarație și un singur email", () =>
    run(async ({ tx, service }) => {
      const input = form();
      const first = await service.submit(input, ip);
      const second = await service.submit(input, ip);
      expect(second).toEqual(first);
      expect(await tx.withdrawalStatement.count()).toBe(1);
      expect(await tx.emailDispatch.count({ where: { template: WITHDRAWAL_ACK_TEMPLATE } })).toBe(
        1,
      );
    }));

  it("refuză pe câmp numele gol, emailul greșit, numărul gol și linkurile", () =>
    run(async ({ tx, service }) => {
      const cases: Array<[Record<string, unknown>, string]> = [
        [{ name: " " }, "name"],
        [{ email: "gresit" }, "email"],
        [{ orderRef: "" }, "orderRef"],
        [{ name: "Vezi https://rau.exemplu" }, "name"],
        [{ orderRef: "www.rau.exemplu" }, "orderRef"],
        [{ items: "intră pe http://rau.exemplu" }, "items"],
      ];
      for (const [over, field] of cases) {
        const error = await service.submit(form(over), ip).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(ValidationError);
        expect(JSON.stringify((error as ValidationError).details)).toContain(field);
      }
      expect(await tx.withdrawalStatement.count()).toBe(0);
    }));

  it("limitează pe adresă de email (deci și emailurile trimise) și spune asta", () =>
    run(async ({ tx, service }) => {
      const outcomes = [];
      for (let i = 0; i < 7; i += 1) {
        outcomes.push((await service.submit(form(), { ip: `203.0.113.${i}` })).outcome);
      }
      expect(outcomes.slice(0, 5)).toEqual(Array(5).fill("accepted"));
      expect(outcomes.slice(5)).toEqual(["limited", "limited"]);
      expect(await tx.withdrawalStatement.count()).toBe(5);
      expect(await tx.emailDispatch.count({ where: { template: WITHDRAWAL_ACK_TEMPLATE } })).toBe(
        5,
      );
    }));

  it("limitează pe adresa IP", () =>
    run(async ({ service }) => {
      const outcomes = [];
      for (let i = 0; i < 21; i += 1) {
        outcomes.push((await service.submit(form({ email: `u${i}@exemplu.test` }), ip)).outcome);
      }
      expect(outcomes.filter((o) => o === "accepted")).toHaveLength(20);
      expect(outcomes[20]).toBe("limited");
    }));
});

describe("declarațiile în admin", () => {
  it("citirea cere returns.view, marcarea cere returns.manage și lasă urmă fără date personale", () =>
    run(async ({ tx, service, order, manager, editor, reader, audit }) => {
      const placed = await order();
      await service.submit(form({ orderRef: placed.number }), ip);
      const saved = await tx.withdrawalStatement.findFirstOrThrow();
      await expect(service.list(editor, {})).rejects.toThrow();
      await expect(service.markHandled(reader, saved.id, "")).rejects.toThrow();
      const open = await service.list(reader, {});
      expect(open.rows.map((r) => r.id)).toEqual([saved.id]);
      expect(open.rows[0]).toMatchObject({ orderNumber: placed.number, needsAttention: false });
      // fără `customers.read_pii` numele și adresa nu ies din serviciu
      expect(open.rows[0]).toMatchObject({ name: "", email: "" });
      expect((await service.get(manager, saved.id)).email).toBe("cumparator@exemplu.test");
      await service.markHandled(manager, saved.id, "Rambursare pornită");
      expect((await service.list(reader, {})).rows).toHaveLength(0);
      expect((await service.list(reader, { view: "handled" })).rows).toHaveLength(1);
      const detail = await service.get(manager, saved.id);
      expect(detail).toMatchObject({ handledNote: "Rambursare pornită" });
      expect(detail.handledBy).toBe(manager.email);
      const logged = JSON.stringify(audit.rows);
      expect(logged).toContain("withdrawal.handled");
      expect(logged).not.toContain("Santinelă");
      expect(logged).not.toContain("cumparator@exemplu.test");
      expect(await service.listForOrder(reader, placed.id)).toHaveLength(1);
    }));
});

describe("constrângerile tabelului", () => {
  const base = () => ({
    name: "A",
    orderRef: "1",
    email: "a@exemplu.test",
    orderMatch: "not_found",
    deadline: "unknown",
    clientKey: randomUUID(),
    submittedAt: new Date(),
  });
  it.each([
    ["potrivire necunoscută", { orderMatch: "altceva" }],
    ["termen necunoscut", { deadline: "altceva" }],
    ["marcată fără autor", { handledAt: new Date() }],
    ["autor fără moment", { handledBy: "x@exemplu.test" }],
    ["notă fără marcare", { handledNote: "x" }],
  ])("baza refuză: %s", async (_label, over) => {
    await expect(
      inRolledBackTransaction(db, (tx) =>
        tx.withdrawalStatement.create({ data: { ...base(), ...over } }),
      ),
    ).rejects.toThrow();
  });
});
