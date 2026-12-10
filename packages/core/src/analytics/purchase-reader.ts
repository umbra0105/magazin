import type { Prisma, PrismaClient } from "@ecom/db";
import { ga4Event, ga4LineItem, type Ga4Event } from "@ecom/shared";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Evenimentul `purchase` al unei comenzi (Faza 17d), citit din comanda confirmată. Doar câmpurile de care are nevoie: numărul,
 * starea, metoda de plată, totalurile și liniile (SKU, titlu, cantitate, preț, marcă, categorie). ⚠️ NU citește emailul, telefonul,
 * numele, adresele, identificatorul clientului sau codul unui cupon, deci nu pot ajunge în eveniment.
 * Întoarce `null` (nu se trimite nimic) când comanda nu e confirmată: ciornă, anulată, plată eșuată sau anulată, card încă
 * neplătit; sau când a fost plasată cu preț de grup (Fidel, VIP, Partener): prețul de grup nu iese niciodată din magazin.
 */
const SENDABLE_STATUSES = new Set(["pending", "confirmed", "processing", "completed"]);
const UNSENDABLE_PAYMENT = new Set(["failed", "cancelled"]);

export async function readPurchaseEvent(db: Db, orderId: string): Promise<Ga4Event | null> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      number: true,
      status: true,
      paymentStatus: true,
      paymentMethod: true,
      groupPricingType: true,
      currency: true,
      totalMinor: true,
      taxMinor: true,
      shippingMinor: true,
      lines: {
        orderBy: { createdAt: "asc" },
        select: {
          sku: true,
          title: true,
          variantTitle: true,
          quantity: true,
          unitSymbol: true,
          unitDecimals: true,
          unitPriceMinor: true,
          lineTotalMinor: true,
          productSnapshot: true,
          variant: {
            select: {
              product: {
                select: {
                  brand: { select: { name: true } },
                  categories: {
                    where: { isPrimary: true },
                    take: 1,
                    select: { category: { select: { name: true } } },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!order) return null;
  if (!SENDABLE_STATUSES.has(order.status)) return null;
  if (UNSENDABLE_PAYMENT.has(order.paymentStatus)) return null;
  if (order.paymentMethod === "card" && order.paymentStatus !== "paid") return null;
  if (order.groupPricingType !== "none") return null;

  return ga4Event("purchase", {
    currency: order.currency,
    valueMinor: order.totalMinor,
    purchase: {
      transactionId: order.number,
      taxMinor: order.taxMinor,
      shippingMinor: order.shippingMinor,
    },
    items: order.lines.map((line) => {
      const snapshot = line.productSnapshot as { basis?: unknown } | null;
      return ga4LineItem({
        sku: line.sku,
        title: line.title,
        variantLabel: line.variantTitle,
        brand: line.variant?.product.brand?.name ?? null,
        category: line.variant?.product.categories[0]?.category.name ?? null,
        basis: snapshot?.basis === "step" ? "step" : "unit",
        unitSymbol: line.unitSymbol,
        unitDecimals: line.unitDecimals,
        quantityTicks: line.quantity.toString(),
        unitPriceMinor: line.unitPriceMinor,
        lineTotalMinor: line.lineTotalMinor,
      });
    }),
  });
}
