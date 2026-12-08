import { randomUUID } from "node:crypto";
import { normalizeEmail } from "../auth/auth-guard";
import type { Db } from "../db-tx";

/**
 * Datele cupoanelor (Faza 17a). Numărul de utilizări nu e un contor: se numără din rândurile `active`. Un client e
 * recunoscut după cont ȘI după email, ca aceeași persoană să nu treacă de limită schimbând doar felul în care comandă.
 */
export interface DiscountCustomer {
  userId: string | null;
  /** Emailul contului sau, la oaspete, cel scris la comandă. */
  email: string | null;
  /** La un client cu cont: emailul de contact scris la comandă, dacă diferă. */
  contactEmail?: string | null;
}

function identity(customer: DiscountCustomer) {
  const emails = [customer.email, customer.contactEmail]
    .map((email) => (email ? normalizeEmail(email) : ""))
    .filter((email) => email !== "");
  return { userId: customer.userId, emails: [...new Set(emails)], email: emails[0] ?? null };
}

export async function discountUsageCounts(
  db: Db,
  discountId: string,
  customer: DiscountCustomer,
): Promise<{ activeUsages: number; customerUsages: number }> {
  const { userId, emails } = identity(customer);
  const rows = await db.$queryRaw<{ total: number; own: number }[]>`
    SELECT count(*)::int AS total,
      count(*) FILTER (WHERE u."customerKey" = ${userId} OR u."customerKey" = ANY(${emails}::text[])
        OR lower(btrim(o.email)) = ANY(${emails}::text[]) OR o."customerId" = ${userId}
        OR o."loyaltyCustomerId" = ${userId})::int AS own
    FROM discount_usage u JOIN customer_order o ON o.id = u."orderId"
    WHERE u."discountId" = ${discountId} AND u.status = 'active'`;
  return { activeUsages: rows[0]?.total ?? 0, customerUsages: rows[0]?.own ?? 0 };
}

/**
 * «Prima comandă»: clientul nu are nicio altă comandă care să nu fie anulată și a cărei plată să nu fi eșuat sau fi fost
 * anulată (deci plătită sau încă în curs). `null` când nu se știe încă cine e (oaspete fără email scris).
 */
export async function hasPriorOrder(db: Db, customer: DiscountCustomer): Promise<boolean | null> {
  const { userId, emails } = identity(customer);
  if (userId === null && emails.length === 0) return null;
  const rows = await db.$queryRaw<{ found: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM customer_order o
      WHERE o.status <> 'cancelled' AND o."paymentStatus" NOT IN ('failed', 'cancelled')
        AND (o."customerId" = ${userId} OR o."loyaltyCustomerId" = ${userId}
          OR lower(btrim(o.email)) = ANY(${emails}::text[]))
    ) AS found`;
  return rows[0]?.found ?? false;
}

export interface ConsumeDiscountInput {
  discountId: string;
  orderId: string;
  customer: DiscountCustomer;
  discountMinor: number;
  shippingDiscountMinor: number;
  now: Date;
}

/**
 * Consumă o utilizare, în tranzacția de plasare, sau întoarce `false` dacă între timp codul a fost oprit, a expirat sau s-a
 * epuizat. Întâi blochează rândul cuponului: plasările aceluiași cod trec una câte una (și așteaptă o modificare din
 * administrare). Abia apoi, într-o instrucțiune NOUĂ, care vede ce au salvat cele dinainte, inserează utilizarea doar dacă
 * limitele mai permit. Într-o singură instrucțiune numărătoarea n-ar vedea utilizările salvate cât a așteptat blocarea.
 * Tot aici se judecă adresa scrisă la comandă («doar prima comandă» și limita pe client), deci și două plasări simultane.
 */
export async function consumeDiscount(tx: Db, input: ConsumeDiscountInput): Promise<boolean> {
  const { userId, email, emails } = identity(input.customer);
  const key = userId ?? email;
  if (key === null) return false;
  await tx.$queryRaw`SELECT id FROM discount WHERE id = ${input.discountId} FOR UPDATE`;
  const inserted = await tx.$executeRaw`
    INSERT INTO discount_usage (id, "discountId", "orderId", "customerKey", code, type, "percentBps", "amountMinor",
      "discountMinor", "shippingDiscountMinor", status, "createdAt")
    SELECT ${randomUUID()}, d.id, ${input.orderId}, ${key}, d.code, d.type, d."percentBps", d."amountMinor",
      ${input.discountMinor}::int, ${input.shippingDiscountMinor}::int, 'active',
      ${input.now}::timestamptz AT TIME ZONE 'utc'
    FROM discount d
    WHERE d.id = ${input.discountId} AND d."isActive"
      AND (d."startsAt" IS NULL OR d."startsAt" <= ${input.now}::timestamptz AT TIME ZONE 'utc')
      AND (d."endsAt" IS NULL OR d."endsAt" > ${input.now}::timestamptz AT TIME ZONE 'utc')
      AND (NOT d."firstOrderOnly" OR NOT EXISTS (
        SELECT 1 FROM customer_order o
        WHERE o.id <> ${input.orderId} AND o.status <> 'cancelled' AND o."paymentStatus" NOT IN ('failed', 'cancelled')
          AND (o."customerId" = ${userId} OR o."loyaltyCustomerId" = ${userId}
            OR lower(btrim(o.email)) = ANY(${emails}::text[]))))
      AND (d."usageLimit" IS NULL OR d."usageLimit" > (
        SELECT count(*) FROM discount_usage u WHERE u."discountId" = d.id AND u.status = 'active'))
      AND (d."usageLimitPerCustomer" IS NULL OR d."usageLimitPerCustomer" > (
        SELECT count(*) FROM discount_usage u JOIN customer_order o ON o.id = u."orderId"
        WHERE u."discountId" = d.id AND u.status = 'active' AND u."orderId" <> ${input.orderId}
          AND (u."customerKey" = ${userId} OR u."customerKey" = ANY(${emails}::text[])
            OR lower(btrim(o.email)) = ANY(${emails}::text[]) OR o."customerId" = ${userId}
            OR o."loyaltyCustomerId" = ${userId})))`;
  return inserted === 1;
}

/** Eliberează utilizarea comenzii, dacă e încă activă. `false` = nu avea sau era deja eliberată. */
export async function releaseDiscountUsage(db: Db, orderId: string, now: Date): Promise<boolean> {
  const released = await db.discountUsage.updateMany({
    where: { orderId, status: "active" },
    data: { status: "released", releasedAt: now },
  });
  return released.count === 1;
}
