import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb, type Prisma } from "@ecom/db";
import { cardHarness } from "../test-utils/payment-fixtures";
import { q, type Harness } from "../test-utils/checkout-fixtures";
import { BOARD_COLUMN_SIZE, listAdminOrders, listOrderBoard } from "./admin-order-list";
import { ORDER_STAGES, orderStageOf, orderStageWhere } from "./order-stages";

/**
 * Tabla de comenzi (mini-faza `admin-panou-comenzi`), pe Postgres real, în tranzacție anulată: condiția de bază de date spune
 * exact ce spune funcția pură, o comandă are cel mult o coloană, nicio comandă nu dispare (tablă + «altele» = toate), iar
 * filtrul `stage` din «Tabel» numără aceleași comenzi ca antetul coloanei.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const STATUSES = [
  "draft",
  "pending",
  "confirmed",
  "processing",
  "completed",
  "cancelled",
  "returned",
] as const;
const FULFILLMENTS = [
  "unfulfilled",
  "partially_fulfilled",
  "fulfilled",
  "in_transit",
  "delivered",
  "returned",
  "cancelled",
] as const;
const SHIPPING = ["courier", "pickup", "digital"] as const;

/** Un client al testului: căutarea după el restrânge lista la comenzile testului, orice ar mai fi în bază. */
const marker = () => `tabla-${randomUUID().slice(0, 8)}`;

async function place(h: Harness, email: string, lines = 1) {
  const cart = [];
  for (let index = 0; index < lines; index += 1) {
    const product = await h.product({ physical: "100" });
    cart.push({ variantId: product.variantId, quantity: q("1") });
  }
  const owner = await h.fill(cart);
  const placed = await h.checkout.place(
    owner,
    await h.input(owner, { contact: { email, phone: "0722 123 456" } }),
  );
  return placed.orderId;
}

/** Anularea cere și momentul ei (CHECK în bază). */
const stateData = (status: (typeof STATUSES)[number], fulfillmentStatus: string) => ({
  status,
  fulfillmentStatus,
  cancelledAt: status === "cancelled" ? new Date() : null,
});

describe("condiția de bază de date și funcția pură", () => {
  it("spun același lucru pe toate combinațiile de stare, expediere și livrare", async () => {
    await cardHarness(async (h) => {
      const id = await place(h, `${marker()}@exemplu.ro`);
      const wrong: string[] = [];
      const base = await h.tx.order.findUniqueOrThrow({ where: { id } });
      for (const shippingMethodCode of SHIPPING) {
        // metoda de livrare e imuabilă după plasare: fiecare cod primește o copie a comenzii
        const copy = await h.tx.order.create({
          data: {
            ...(Object.fromEntries(
              Object.entries(base).filter(([, value]) => value !== null),
            ) as unknown as Prisma.OrderUncheckedCreateInput),
            id: randomUUID(),
            number: `${base.number}-${shippingMethodCode}`,
            idempotencyKey: randomUUID(),
            shippingMethodCode,
          },
        });
        for (const status of STATUSES) {
          for (const fulfillmentStatus of FULFILLMENTS) {
            const facts = { status, fulfillmentStatus, shippingMethodCode };
            await h.tx.order.update({
              where: { id: copy.id },
              data: stateData(status, fulfillmentStatus),
            });
            const found: string[] = [];
            for (const filter of [...ORDER_STAGES, "other" as const]) {
              const count = await h.tx.order.count({
                where: { AND: [{ id: copy.id }, orderStageWhere(filter)] },
              });
              if (count > 0) found.push(filter);
            }
            const expected = orderStageOf(facts) ?? "other";
            if (found.join() !== expected) {
              wrong.push(
                `${status}/${fulfillmentStatus}/${shippingMethodCode}: ${found.join() || "nimic"} ≠ ${expected}`,
              );
            }
          }
        }
      }
      expect(wrong).toEqual([]);
    });
  }, 60_000);
});

describe("listOrderBoard", () => {
  it("pune fiecare comandă în cel mult o coloană, numără restul și se potrivește cu filtrul din «Tabel»", async () => {
    await cardHarness(async (h) => {
      const tag = marker();
      const email = `${tag}@exemplu.ro`;
      const states = [
        ["pending", "unfulfilled"],
        ["confirmed", "unfulfilled"],
        ["processing", "unfulfilled"],
        ["processing", "fulfilled"],
        ["processing", "in_transit"],
        ["processing", "delivered"],
        ["cancelled", "unfulfilled"],
      ] as const;
      const ids: string[] = [];
      for (const [index, [status, fulfillmentStatus]] of states.entries()) {
        const id = await place(h, email, index === 0 ? 3 : 1);
        await h.tx.order.update({ where: { id }, data: stateData(status, fulfillmentStatus) });
        ids.push(id);
      }

      const board = await listOrderBoard(h.tx, { q: tag }, { pii: true });

      expect(board.columns.map((column) => column.stage)).toEqual([...ORDER_STAGES]);
      expect(board.columns.map((column) => column.total)).toEqual([1, 1, 2, 1, 1]);
      expect(board.total).toBe(7);
      expect(board.other).toBe(1);
      const shown = board.columns.flatMap((column) => column.cards.map((card) => card.id));
      expect(new Set(shown).size).toBe(shown.length);
      expect([...shown].sort()).toEqual(ids.slice(0, 6).sort());

      const first = board.columns[0]?.cards[0];
      expect(first?.firstLine).toBeTruthy();
      expect(first?.moreLines).toBe(2);

      for (const column of board.columns) {
        const table = await listAdminOrders(h.tx, { q: tag, stage: column.stage }, { pii: true });
        expect(table.total).toBe(column.total);
      }
      const rest = await listAdminOrders(h.tx, { q: tag, stage: "other" }, { pii: true });
      expect(rest.rows.map((row) => row.id)).toEqual([ids[6]]);
    });
  }, 60_000);

  it("o coloană lungă arată primele fișe, dar numără tot; fără drept la date personale nu apar nume și e-mail", async () => {
    await cardHarness(async (h) => {
      const tag = marker();
      for (let index = 0; index < BOARD_COLUMN_SIZE + 2; index += 1) {
        await place(h, `${tag}@exemplu.ro`);
      }

      const board = await listOrderBoard(h.tx, { q: tag }, { pii: false });

      const prepare = board.columns.find((column) => column.stage === "prepare");
      expect(prepare?.total).toBe(BOARD_COLUMN_SIZE + 2);
      expect(prepare?.cards).toHaveLength(BOARD_COLUMN_SIZE);
      expect(JSON.stringify(board)).not.toContain(tag);
      expect(
        prepare?.cards.every((card) => card.customerName === null && card.email === null),
      ).toBe(true);
    });
  }, 60_000);
});
