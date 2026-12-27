import { expect } from "vitest";
import type { Prisma, PrismaClient } from "@ecom/db";

/**
 * Cursă deterministă pe Postgres real: ține o tranzacție deschisă după `hold`, pornește `blocked` pe alte conexiuni, verifică
 * faptul că AȘTEAPTĂ și abia apoi comite. Întoarce rezultatul lui `blocked`, reușit sau refuzat.
 */
export async function whileHeld<T>(
  db: PrismaClient,
  hold: (tx: Prisma.TransactionClient) => Promise<unknown>,
  blocked: () => Promise<T>,
): Promise<PromiseSettledResult<T>> {
  let pending: Promise<PromiseSettledResult<T>> | undefined;
  let settled = false;
  await db.$transaction(
    async (tx) => {
      await hold(tx);
      pending = blocked().then(
        (value): PromiseSettledResult<T> => {
          settled = true;
          return { status: "fulfilled", value };
        },
        (reason: unknown): PromiseSettledResult<T> => {
          settled = true;
          return { status: "rejected", reason };
        },
      );
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      expect(settled, "cererea trebuia să aștepte tranzacția ținută deschisă").toBe(false);
    },
    { maxWait: 15_000, timeout: 30_000 },
  );
  return pending!;
}
