import type { Prisma } from "@ecom/db";

/**
 * Etapele tablei de comenzi (mini-faza `admin-panou-comenzi`): DOAR o vedere peste stările de azi (`status`, `fulfillmentStatus`),
 * fără stări sau tranziții noi. O comandă are cel mult o etapă; anulatele, returnatele și ciornele nu au loc pe tablă și se văd
 * în «Tabel» (filtrul «altele»). Funcția pură și condiția de bază de date spun același lucru (un test pe Postgres le compară pe
 * toate combinațiile).
 */
export const ORDER_STAGES = ["payment", "prepare", "ready", "road", "delivered"] as const;
export type OrderStage = (typeof ORDER_STAGES)[number];
/** Filtrul din «Tabel»: o etapă sau «altele» (tot ce nu are loc pe tablă). */
export type OrderStageFilter = OrderStage | "other";

export interface OrderStageFacts {
  status: string;
  fulfillmentStatus: string;
  /** `pickup`, `digital` sau codul metodei de livrare. */
  shippingMethodCode: string;
}

/** Comenzile aflate în lucru sau încheiate cu bine (cele pe care le duce tabla după plată). */
const ACTIVE = ["confirmed", "processing", "completed"];
/** Livrarea încheiată rău: coletul întors sau livrarea anulată nu au loc pe tablă. */
const DEAD_FULFILLMENT = ["returned", "cancelled"];
/** Codul de livrare al comenzilor 100% digitale (nu primesc AWB; «livrate» odată cu accesul). */
export const DIGITAL_CODE = "digital";

export function orderStageOf(facts: OrderStageFacts): OrderStage | null {
  const { status, fulfillmentStatus: fulfillment } = facts;
  if (DEAD_FULFILLMENT.includes(fulfillment)) return null;
  if (status === "pending") return "payment";
  if (!ACTIVE.includes(status)) return null;
  const digital = facts.shippingMethodCode === DIGITAL_CODE;
  if (fulfillment === "delivered" || (fulfillment === "fulfilled" && digital)) return "delivered";
  if (fulfillment === "in_transit") return "road";
  if (fulfillment === "fulfilled" || fulfillment === "partially_fulfilled") return "ready";
  // neexpediată
  if (status === "processing") return "ready";
  return status === "confirmed" ? "prepare" : null;
}

const DIGITAL_DONE: Prisma.OrderWhereInput = {
  fulfillmentStatus: "fulfilled",
  shippingMethodCode: DIGITAL_CODE,
};

const STAGE_WHERE: Record<OrderStage, Prisma.OrderWhereInput> = {
  payment: { status: "pending", fulfillmentStatus: { notIn: DEAD_FULFILLMENT } },
  prepare: { status: "confirmed", fulfillmentStatus: "unfulfilled" },
  ready: {
    OR: [
      { status: "processing", fulfillmentStatus: "unfulfilled" },
      { status: { in: ACTIVE }, fulfillmentStatus: "partially_fulfilled" },
      {
        status: { in: ACTIVE },
        fulfillmentStatus: "fulfilled",
        NOT: { shippingMethodCode: DIGITAL_CODE },
      },
    ],
  },
  road: { status: { in: ACTIVE }, fulfillmentStatus: "in_transit" },
  delivered: {
    status: { in: ACTIVE },
    OR: [{ fulfillmentStatus: "delivered" }, DIGITAL_DONE],
  },
};

export function orderStageWhere(filter: OrderStageFilter): Prisma.OrderWhereInput {
  if (filter === "other") {
    return { NOT: { OR: ORDER_STAGES.map((stage) => STAGE_WHERE[stage]) } };
  }
  return STAGE_WHERE[filter];
}
