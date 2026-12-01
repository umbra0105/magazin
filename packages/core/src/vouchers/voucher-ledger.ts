import { inTx, type Db } from "../db-tx";
import { generateVoucherCode } from "./voucher-codes";
import { VoucherError } from "./voucher-errors";

/**
 * Registrul de vouchere (Faza 15c): SINGURUL cod care creează vouchere și scrie în `voucher_transaction`. Soldul nu se scrie de
 * aici: îl ține triggerul registrului, care refuză un sold negativ, o folosire pe un voucher inactiv sau expirat și orice
 * mișcare pe un voucher anulat. Orice funcție care scrie primește tranzacția apelantului și blochează întâi voucherul
 * (`FOR UPDATE`), deci operațiile aceluiași voucher se serializează; toate sunt idempotente.
 *
 * Expirarea: contează cel mai TÂRZIU dintre ceasul bazei și cel al apelantului, deci un voucher expirat după ceasul bazei nu
 * se poate folosi nici când ceasul aplicației e în urmă.
 */

const COLLISION_ATTEMPTS = 5;

export interface IssueVoucherInput {
  valueMinor: number;
  expiresAt: Date;
  prefix: string;
  now: Date;
  email?: string | null;
  message?: string | null;
  /** Comanda și linia cu care s-a cumpărat: o linie aduce un singur voucher. */
  purchasedOrderId?: string;
  purchasedOrderLineId?: string;
  /** Doar teste: generatorul de coduri. */
  generate?: () => string;
}

export interface IssuedVoucher {
  voucherId: string;
  /** ⚠️ Codul în clar: doar pentru emailul destinatarului; nu se loghează. */
  code: string;
  /** `false` când linia cumpărată avea deja voucherul ei. */
  created: boolean;
}

export async function issueVoucher(tx: Db, input: IssueVoucherInput): Promise<IssuedVoucher> {
  const byLine = async () =>
    input.purchasedOrderLineId
      ? tx.voucher.findUnique({
          where: { purchasedOrderLineId: input.purchasedOrderLineId },
          select: { id: true, code: true },
        })
      : null;
  const existing = await byLine();
  if (existing) return { voucherId: existing.id, code: existing.code, created: false };
  const generate = input.generate ?? (() => generateVoucherCode(input.prefix));
  for (let attempt = 0; attempt < COLLISION_ATTEMPTS; attempt++) {
    const code = generate();
    // `skipDuplicates`: un cod existent sau o linie deja servită nu strică tranzacția
    const rows = await tx.voucher.createManyAndReturn({
      data: [
        {
          code,
          initialValueMinor: input.valueMinor,
          expiresAt: input.expiresAt,
          createdAt: input.now,
          issuedToEmail: input.email ?? null,
          message: input.message ?? null,
          purchasedOrderId: input.purchasedOrderId ?? null,
          purchasedOrderLineId: input.purchasedOrderLineId ?? null,
        },
      ],
      skipDuplicates: true,
      select: { id: true },
    });
    const id = rows[0]?.id;
    if (id) {
      await tx.voucherTransaction.create({
        data: {
          voucherId: id,
          type: "issue",
          amountMinor: input.valueMinor,
          orderId: input.purchasedOrderId ?? null,
          idempotencyKey: `issue:${id}`,
          createdAt: input.now,
        },
      });
      return { voucherId: id, code, created: true };
    }
    const winner = await byLine();
    if (winner) return { voucherId: winner.id, code: winner.code, created: false };
  }
  throw new VoucherError(
    "VOUCHER_CODE_COLLISION",
    "Nu s-a putut genera un cod unic: încearcă din nou",
  );
}

export interface LockedVoucher {
  id: string;
  status: string;
  balanceMinor: number;
  expiresAt: Date;
  /** Expirat față de cel mai târziu dintre ceasul bazei și `now`. */
  expired: boolean;
}

/** Blochează voucherul (`FOR UPDATE`) și întoarce starea lui; `null` dacă nu există. */
export async function lockVoucher(
  tx: Db,
  voucherId: string,
  now: Date,
): Promise<LockedVoucher | null> {
  const at = now.toISOString();
  const rows = await tx.$queryRaw<LockedVoucher[]>`
    SELECT "id", "status", "balanceMinor", "expiresAt",
      ("expiresAt" <= GREATEST(${at}::timestamptz AT TIME ZONE 'utc', now() AT TIME ZONE 'utc')) AS "expired"
    FROM voucher WHERE id = ${voucherId} FOR UPDATE`;
  return rows[0] ?? null;
}

const rowCount = (tx: Db, voucherId: string): Promise<number> =>
  tx.voucherTransaction.count({ where: { voucherId } });

/** Banii reținuți de o comandă din voucherul ei: folosiri minus eliberări. */
export async function heldForOrder(db: Db, orderId: string): Promise<number> {
  const sum = await db.voucherTransaction.aggregate({
    where: { orderId, type: { in: ["redeem", "release"] } },
    _sum: { amountMinor: true },
  });
  return Math.max(0, -(sum._sum.amountMinor ?? 0));
}

/** Voucherul folosit de o comandă, după registru; `null` dacă n-a folosit niciunul. */
async function voucherOfOrder(db: Db, orderId: string): Promise<string | null> {
  const row = await db.voucherTransaction.findFirst({
    where: { orderId, type: "redeem" },
    orderBy: { seq: "asc" },
    select: { voucherId: true },
  });
  return row?.voucherId ?? null;
}

const changed = (): VoucherError =>
  new VoucherError(
    "VOUCHER_BALANCE_CHANGED",
    "Soldul voucherului s-a schimbat între timp: reia finalizarea comenzii",
  );

/**
 * Reține `amountMinor` din voucher pentru o comandă (decizia 8): un UPDATE CONDIȚIONAT (sold suficient, activ, neexpirat) care
 * blochează rândul, apoi rândul de registru. Dacă soldul s-a schimbat, refuză cu totul («cât mai poate» nu există). Dacă
 * comanda are deja suma reținută, nu mai face nimic.
 */
export async function redeemVoucher(
  tx: Db,
  input: { voucherId: string; orderId: string; amountMinor: number; now: Date },
): Promise<void> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw changed();
  const locked = await lockVoucher(tx, input.voucherId, input.now);
  if (!locked) throw changed();
  if ((await heldForOrder(tx, input.orderId)) > 0) return;
  const at = input.now.toISOString();
  const matched = await tx.$executeRaw`
    UPDATE voucher SET "updatedAt" = "updatedAt"
    WHERE id = ${input.voucherId} AND "status" = 'active' AND "balanceMinor" >= ${input.amountMinor}
      AND "expiresAt" > GREATEST(${at}::timestamptz AT TIME ZONE 'utc', now() AT TIME ZONE 'utc')`;
  if (matched !== 1) throw changed();
  await tx.voucherTransaction.create({
    data: {
      voucherId: input.voucherId,
      type: "redeem",
      amountMinor: -input.amountMinor,
      orderId: input.orderId,
      idempotencyKey: `redeem:${input.orderId}:${await rowCount(tx, input.voucherId)}`,
      createdAt: input.now,
    },
  });
}

/** Scoate tot soldul unui voucher blocat și ajuns la termen (valoarea pierdută rămâne în registru). */
async function writeExpiry(
  tx: Db,
  voucherId: string,
  balanceMinor: number,
  now: Date,
): Promise<void> {
  await tx.voucherTransaction.create({
    data: {
      voucherId,
      type: "expire",
      amountMinor: -balanceMinor,
      idempotencyKey: `expire:${voucherId}:${await rowCount(tx, voucherId)}`,
      createdAt: now,
    },
  });
}

/**
 * Eliberează rezervarea de voucher a unei comenzi NEPLĂTITE (anulare, plată eșuată, rezervare expirată). O singură dată:
 * suma se calculează sub blocarea voucherului. Pe un voucher anulat nu se întoarce nimic; pe unul expirat între timp suma se
 * întoarce și expiră imediat (nu se poate folosi, dar se vede în registru). Întoarce suma eliberată.
 */
export async function releaseVoucherHold(
  tx: Db,
  input: { orderId: string; now: Date },
): Promise<number> {
  const voucherId = await voucherOfOrder(tx, input.orderId);
  if (!voucherId) return 0;
  const locked = await lockVoucher(tx, voucherId, input.now);
  if (!locked || locked.status === "cancelled") return 0;
  const held = await heldForOrder(tx, input.orderId);
  if (held === 0) return 0;
  await tx.voucherTransaction.create({
    data: {
      voucherId,
      type: "release",
      amountMinor: held,
      orderId: input.orderId,
      idempotencyKey: `release:${input.orderId}:${await rowCount(tx, voucherId)}`,
      createdAt: input.now,
    },
  });
  if (locked.expired) await writeExpiry(tx, voucherId, locked.balanceMinor + held, input.now);
  return held;
}

export interface RestoreResult {
  /** Întors pe soldul voucherului. */
  restoredMinor: number;
  /** Nerestituit: voucherul e expirat sau anulat (niciodată în bani, niciodată un voucher nou). */
  forfeitedMinor: number;
}

const FORFEIT_REASON = "forfeit";

/**
 * Restituie pe SOLDUL ACELUIAȘI voucher o parte dintr-o vânzare deja făcută (retur, anulare, card rambursat integral), cel mult
 * cât a folosit comanda și n-a fost deja restituit. `sourceKey` identifică sursa: aceeași sursă nu restituie de două ori. Un
 * voucher expirat nu primește nimic de folosit (suma intră și expiră în aceeași clipă, ca pierderea să se vadă); unul anulat nu
 * mai primește nimic.
 */
export async function restoreToVoucher(
  tx: Db,
  input: { orderId: string; amountMinor: number; sourceKey: string; now: Date },
): Promise<RestoreResult> {
  const nothing = { restoredMinor: 0, forfeitedMinor: 0 };
  if (input.amountMinor <= 0) return nothing;
  const voucherId = await voucherOfOrder(tx, input.orderId);
  if (!voucherId) return nothing;
  const locked = await lockVoucher(tx, voucherId, input.now);
  if (!locked) return nothing;
  const key = `refund:${input.sourceKey}`;
  const done = await tx.voucherTransaction.findUnique({
    where: { idempotencyKey: key },
    select: { amountMinor: true, reason: true },
  });
  if (done) {
    return done.reason === FORFEIT_REASON
      ? { restoredMinor: 0, forfeitedMinor: done.amountMinor }
      : { restoredMinor: done.amountMinor, forfeitedMinor: 0 };
  }
  const returned = await tx.voucherTransaction.aggregate({
    where: { orderId: input.orderId, type: "refund" },
    _sum: { amountMinor: true },
  });
  const left = (await heldForOrder(tx, input.orderId)) - (returned._sum.amountMinor ?? 0);
  const amount = Math.min(input.amountMinor, Math.max(0, left));
  if (amount === 0) return nothing;
  if (locked.status === "cancelled") return { restoredMinor: 0, forfeitedMinor: amount };
  const expired = locked.expired || locked.status === "expired";
  await tx.voucherTransaction.create({
    data: {
      voucherId,
      type: "refund",
      amountMinor: amount,
      orderId: input.orderId,
      reason: expired ? FORFEIT_REASON : null,
      idempotencyKey: key,
      createdAt: input.now,
    },
  });
  if (expired) {
    await writeExpiry(tx, voucherId, locked.balanceMinor + amount, input.now);
    return { restoredMinor: 0, forfeitedMinor: amount };
  }
  return { restoredMinor: amount, forfeitedMinor: 0 };
}

const requireReason = (reason: string): string => {
  const text = reason.trim();
  if (text === "" || text.length > 500) {
    throw new VoucherError("VOUCHER_REASON_REQUIRED", "Scrie un motiv (cel mult 500 de caractere)");
  }
  return text;
};

const mustLock = async (tx: Db, voucherId: string, now: Date): Promise<LockedVoucher> => {
  const locked = await lockVoucher(tx, voucherId, now);
  if (!locked) throw new VoucherError("VOUCHER_NOT_FOUND", "Voucherul nu există");
  return locked;
};

/**
 * Ajustarea din admin: DOAR în minus (corectarea unei erori sau o fraudă), cu motiv. Creșterea e refuzată: ar crea valoare fără
 * vânzare, adică un voucher gratuit (funcție amânată).
 */
export async function adjustVoucherDown(
  tx: Db,
  input: {
    voucherId: string;
    /** Cu semn: negativ scade. */
    deltaMinor: number;
    reason: string;
    actorId: string;
    key: string;
    now: Date;
  },
): Promise<void> {
  if (input.deltaMinor > 0) {
    throw new VoucherError("VOUCHER_INCREASE_REFUSED", "Voucher gratuit: funcție amânată");
  }
  const reason = requireReason(input.reason);
  const locked = await mustLock(tx, input.voucherId, input.now);
  const idempotencyKey = `adjust:${input.key}`;
  const done = await tx.voucherTransaction.findUnique({
    where: { idempotencyKey },
    select: { id: true },
  });
  if (done) return;
  if (locked.status !== "active" || locked.expired) {
    throw new VoucherError("VOUCHER_STATE_INVALID", "Doar un voucher activ se poate ajusta");
  }
  if (
    !Number.isSafeInteger(input.deltaMinor) ||
    input.deltaMinor === 0 ||
    -input.deltaMinor > locked.balanceMinor
  ) {
    throw new VoucherError(
      "VOUCHER_ADJUST_INVALID",
      "Suma de scăzut trebuie să fie pozitivă și cel mult soldul voucherului",
    );
  }
  await tx.voucherTransaction.create({
    data: {
      voucherId: input.voucherId,
      type: "adjust",
      amountMinor: input.deltaMinor,
      reason,
      actorId: input.actorId,
      idempotencyKey,
      createdAt: input.now,
    },
  });
}

/** Anularea (cu motiv): soldul ajunge la 0 și voucherul nu se mai poate folosi sau primi bani înapoi. Idempotentă. */
export async function cancelVoucher(
  tx: Db,
  input: { voucherId: string; reason: string; actorId: string; now: Date; orderId?: string },
): Promise<{ alreadyCancelled: boolean; removedMinor: number }> {
  const reason = requireReason(input.reason);
  const locked = await mustLock(tx, input.voucherId, input.now);
  if (locked.status === "cancelled") return { alreadyCancelled: true, removedMinor: 0 };
  await tx.voucherTransaction.create({
    data: {
      voucherId: input.voucherId,
      type: "cancel",
      amountMinor: -locked.balanceMinor,
      reason,
      actorId: input.actorId,
      orderId: input.orderId ?? null,
      idempotencyKey: `cancel:${input.voucherId}`,
      createdAt: input.now,
    },
  });
  return { alreadyCancelled: false, removedMinor: locked.balanceMinor };
}

/**
 * Jobul de expirare (decizia 13): trece în «expirat» voucherele cu termenul trecut și cu sold, câte unul în tranzacția lui,
 * re-verificat sub blocare (idempotent). `ids` restrânge la anumite vouchere (teste, `dev:voucher`).
 */
export async function expireDueVouchers(
  db: Db,
  options: { now: Date; limit?: number; ids?: readonly string[] },
): Promise<{ vouchers: number; amountMinor: number }> {
  const at = options.now.toISOString();
  const all = options.ids === undefined;
  const ids = [...(options.ids ?? [])];
  const due = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM voucher
    WHERE "status" = 'active' AND "balanceMinor" > 0
      AND "expiresAt" <= GREATEST(${at}::timestamptz AT TIME ZONE 'utc', now() AT TIME ZONE 'utc')
      AND (${all}::boolean OR id = ANY(${ids}::text[]))
    ORDER BY "expiresAt", id
    LIMIT ${options.limit ?? 500}`;
  let vouchers = 0;
  let amountMinor = 0;
  for (const { id } of due) {
    const lost = await inTx(db, async (tx) => {
      const locked = await lockVoucher(tx, id, options.now);
      if (!locked || locked.status !== "active" || !locked.expired || locked.balanceMinor === 0) {
        return 0;
      }
      await writeExpiry(tx, id, locked.balanceMinor, options.now);
      return locked.balanceMinor;
    });
    if (lost > 0) {
      vouchers += 1;
      amountMinor += lost;
    }
  }
  return { vouchers, amountMinor };
}

export interface BalanceMismatch {
  voucherId: string;
  balanceMinor: number;
  ledgerMinor: number;
}

/** Voucherele al căror sold păstrat diferă de cel recalculat din registru (așteptat: niciunul). */
export async function verifyVoucherBalances(db: Db): Promise<BalanceMismatch[]> {
  return db.$queryRaw<BalanceMismatch[]>`
    SELECT v.id AS "voucherId", v."balanceMinor" AS "balanceMinor",
      COALESCE(SUM(t."amountMinor"), 0)::int AS "ledgerMinor"
    FROM voucher v LEFT JOIN voucher_transaction t ON t."voucherId" = v.id
    GROUP BY v.id
    HAVING v."balanceMinor" <> COALESCE(SUM(t."amountMinor"), 0)`;
}
