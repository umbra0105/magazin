/**
 * Utilitar DOAR pentru dezvoltare (nu face parte din pachetul distribuit): mută datele voucherelor cadou cu N zile ÎN TRECUT,
 * ca să verifici în browser avertizarea de expirare și expirarea fără să aștepți, apoi rulează joburile lor. Nu atinge
 * registrul (e imuabil) și nu schimbă solduri: doar `createdAt` și `expiresAt` ale voucherelor.
 *
 *   npm.cmd run dev:voucher -- --zile=340   # voucherele de un an intră în fereastra de avertizare
 *   npm.cmd run dev:voucher -- --zile=30    # cele rămase cu mai puțin de 30 de zile expiră
 *   npm.cmd run dev:voucher -- --zile=0     # doar rulează joburile (creare, avertizare, expirare)
 *
 * Fereastra de retragere de 14 zile ține de comandă, nu de voucher: nu se mută de aici. ⚠️ Scrie în baza de dezvoltare, iar
 * mutarea nu se anulează. Refuză producția și orice bază sau Redis care nu sunt locale.
 */
import { assertDevFlagEnvironment } from "../src/features/dev-flag";
import { expireDueVouchers } from "../src/vouchers/voucher-ledger";
import { createDueVouchers, warnExpiringVouchers } from "../src/vouchers/voucher-purchase";
import { getDb, loadRootEnv } from "./_runtime";

loadRootEnv();

const argument = process.argv.slice(2).find((value) => value.startsWith("--zile="));
const days = argument ? Number(argument.slice("--zile=".length)) : Number.NaN;
if (!Number.isInteger(days) || days < 0 || days > 3_650) {
  console.error("Folosire: npm run dev:voucher -- --zile=<număr întreg între 0 și 3650>");
  process.exit(1);
}

try {
  if (process.env["NODE_ENV"] === "production" || process.env["APP_ENV"] === "production") {
    throw new Error("producție");
  }
  // refuză înainte de orice conexiune o bază sau un Redis care nu sunt locale
  assertDevFlagEnvironment(process.env);
} catch {
  console.error("Refuz: scriptul de dezvoltare pentru vouchere rulează doar pe un mediu local.");
  process.exit(1);
}

const db = getDb();
try {
  if (days > 0) {
    const moved = await db.$transaction(async (tx) => {
      // baza permite schimbarea datelor unui voucher doar în tranzacția care pune acest semn
      await tx.$executeRaw`SET LOCAL ecom.dev_voucher_dates = 'on'`;
      return tx.$executeRaw`
        UPDATE voucher
        SET "createdAt" = "createdAt" - make_interval(days => ${days}::int),
            "expiresAt" = "expiresAt" - make_interval(days => ${days}::int)`;
    });
    console.log(`Am mutat ${moved} vouchere cu ${days} zile în trecut.`);
  }
  const now = new Date();
  const created = await createDueVouchers(db, { now });
  console.log(`  creare:       ${created.created} vouchere noi (plăți confirmate)`);
  const warned = await warnExpiringVouchers(db, { now });
  console.log(`  avertizare:   ${warned.warned} emailuri puse în coadă (le trimite workerul)`);
  const expired = await expireDueVouchers(db, { now });
  console.log(`  expirare:     ${expired.vouchers} vouchere`);
} finally {
  await db.$disconnect();
}
