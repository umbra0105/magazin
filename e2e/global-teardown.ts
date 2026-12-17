import { spawnSync } from "node:child_process";
import { rm } from "node:fs/promises";
import {
  removeAllE2eDemoPayments,
  removeAllE2eDiscounts,
  removeAllE2eOrders,
  removeAllE2eVouchers,
  removeE2eDemoCarrier,
  removeE2eDemoInvoicing,
  removeE2eLegalVersions,
  removeE2eStock,
} from "../packages/core/test/e2e-support";
import { cleanupE2eUsers } from "../packages/db/test/cleanup-e2e-users";

/**
 * După testele E2E: șterge utilizatorii creați de teste. Convenția: orice cont creat de un test
 * E2E are emailul `e2e-<id>@example.test`. Rulează doar pe baza de test (gardă în funcție).
 */
export default async function globalTeardown(): Promise<void> {
  // extensiile de interfață de probă (Faza 19) au fost generate în aplicație pentru build-ul E2E: harta se readuce la cea GOALĂ din depozit
  const restored = spawnSync(
    process.execPath,
    ["scripts/generate-extension-ui.mjs", "--source", "extensii-de-probă-inexistente"],
    { cwd: process.cwd(), encoding: "utf8" },
  );
  if (restored.status !== 0)
    console.error("[e2e] nu am putut readuce harta extensiilor de interfață:", restored.stderr);

  const removed = await cleanupE2eUsers(process.env["TEST_DATABASE_URL"]);
  if (removed > 0) console.log(`[e2e] șterși ${removed} utilizatori de test`);
  // produsele de stoc de test: fiecare fișier își șterge ale lui (pe tag); aici, la final, orice rest (un fișier întrerupt)
  const stock = await removeE2eStock();
  if (stock > 0) console.log(`[e2e] șterse ${stock} produse de stoc de test rămase`);
  // comenzile și plățile E2E: fiecare spec își șterge comenzile pe tag; starea comună a plăților (integrarea DEMO, furnizorul de card,
  // evenimentele care nu se leagă de o comandă) și orice rest (un fișier întrerupt) se șterg aici, când nu mai rulează teste
  await removeAllE2eDemoPayments();
  await removeE2eDemoCarrier();
  await removeE2eDemoInvoicing();
  const orders = await removeAllE2eOrders();
  // voucherele rămase fără comandă și produsul «Voucher cadou» (după comenzi, care le referă)
  await removeAllE2eVouchers();
  // cupoanele de test, tot după comenzile care le referă
  await removeAllE2eDiscounts();
  await removeE2eLegalVersions();
  if (orders > 0) console.log(`[e2e] șterse ${orders} comenzi E2E rămase`);
  const storage = process.env["E2E_STORAGE_DIR"];
  if (storage && /ecom-e2e-storage$/.test(storage)) {
    await rm(storage, { recursive: true, force: true });
  }
}
