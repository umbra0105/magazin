import { z } from "zod";
import { ValidationError } from "@ecom/shared";
import type { Db } from "../db-tx";
import { DISCOUNT_PREFIX_MAX, generateDiscountCode } from "./discount-codes";
import { DISCOUNT_NAME_MAX } from "./discount-admin";

/**
 * Crearea unui cupon procentual din cod intern, FĂRĂ subiect de administrare (Faza 17c): folosit de cuponul de bun venit al
 * newsletterului. Nu schimbă comportamentul ecranelor de administrare și nu atinge serviciul `DiscountAdminService`; produce un rând
 * `Discount` obișnuit, cu aceleași reguli de valabilitate, consum și eliberare ca orice cupon din Faza 17a.
 *
 * ⚠️ Codul NU se întoarce, nu intră în loguri, în audit sau în mesaje de eroare: cine are nevoie de el (emailul de bun venit) îl
 * citește din baza de date în momentul trimiterii. Nu scrie în audit (nu există un administrator care să facă acțiunea).
 */
const inputSchema = z.object({
  name: z.string().trim().min(1).max(DISCOUNT_NAME_MAX),
  codePrefix: z
    .string()
    .max(DISCOUNT_PREFIX_MAX)
    .regex(/^[A-Z0-9]*$/),
  percentBps: z.number().int().min(1).max(10_000),
  minSubtotalMinor: z.number().int().min(0).max(1_000_000_000).nullable(),
  endsAt: z.date(),
  firstOrderOnly: z.boolean(),
  usageLimit: z.number().int().min(1).max(1_000_000),
  usageLimitPerCustomer: z.number().int().min(1).max(1_000_000).nullable(),
  notForDiscountedGroups: z.boolean(),
});

export type InternalPercentCouponInput = z.input<typeof inputSchema>;

const ATTEMPTS = 5;

export async function createInternalPercentCoupon(
  db: Db,
  input: InternalPercentCouponInput,
): Promise<{ id: string }> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError("Datele cuponului intern nu sunt valide");
  }
  const rules = parsed.data;
  // o coliziune de cod (practic imposibilă) se sare: `createMany` cu `skipDuplicates` nu aruncă și nu strică tranzacția
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const code = generateDiscountCode(rules.codePrefix);
    const created = await db.discount.createManyAndReturn({
      data: [
        {
          code,
          name: rules.name,
          type: "percent",
          percentBps: rules.percentBps,
          minSubtotalMinor: rules.minSubtotalMinor,
          endsAt: rules.endsAt,
          firstOrderOnly: rules.firstOrderOnly,
          usageLimit: rules.usageLimit,
          usageLimitPerCustomer: rules.usageLimitPerCustomer,
          notForDiscountedGroups: rules.notForDiscountedGroups,
        },
      ],
      skipDuplicates: true,
      select: { id: true },
    });
    const first = created[0];
    if (first) return { id: first.id };
  }
  throw new Error("Nu s-a putut genera un cod unic");
}
