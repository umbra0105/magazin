import { execSync } from "node:child_process";
import { resolve } from "node:path";
import {
  clearE2eRateLimits,
  removeAllE2eCms,
  removeAllE2eDemoPayments,
  removeAllE2eDiscounts,
  removeAllE2eOrders,
  removeAllE2eVouchers,
  removeE2eDemoCarrier,
  removeE2eDemoInvoicing,
  removeE2eLegalVersions,
  resetE2eStoreContent,
} from "../packages/core/test/e2e-support";
import { cleanupE2eUsers, setTestSetting } from "../packages/db/test/cleanup-e2e-users";
import { prepareTestDatabase } from "../packages/db/test/prepare-test-database";

/**
 * Înaintea testelor E2E: creează baza de test dacă lipsește și îi aplică migrațiile (aceeași
 * procedură ca la testele de integrare, cu aceeași gardă: refuză baza și Redis-ul de dezvoltare).
 * Rulează din rădăcina proiectului (`pnpm test:e2e`).
 */
export default async function globalSetup(): Promise<void> {
  await prepareTestDatabase(
    process.env["TEST_DATABASE_URL"],
    process.env["TEST_REDIS_URL"],
    resolve(process.cwd(), "packages", "db"),
  );

  // Rulările E2E oprite din afară nu apucă `global-teardown`: conturile `e2e-*` rămase sunt curățate
  // la începutul rulării, nu doar la final (garda „test” e în funcție).
  const leftover = await cleanupE2eUsers(process.env["TEST_DATABASE_URL"]);
  if (leftover > 0)
    console.log(`[e2e] șterse ${leftover} conturi e2e-* rămase din rulări anterioare`);

  // Comenzile și plățile E2E rămase dintr-o rulare întreruptă (curățarea GLOBALĂ: aici nu rulează încă niciun test; specurile își
  // șterg doar ce e al lor, pe tag). Întâi plățile (rambursările blochează ștergerea comenzilor).
  await removeAllE2eDemoPayments();
  await removeE2eDemoCarrier();
  await removeE2eDemoInvoicing();
  const orders = await removeAllE2eOrders();
  // voucherele rămase fără comandă și produsul «Voucher cadou» (după comenzi, care le referă)
  await removeAllE2eVouchers();
  // cupoanele de test, tot după comenzile care le referă
  await removeAllE2eDiscounts();
  if (orders > 0) console.log(`[e2e] șterse ${orders} comenzi E2E rămase din rulări anterioare`);

  // Pagini și meniuri rămase dintr-o rulare întreruptă: seed-ul de mai jos le pune la loc pe cele implicite.
  await removeAllE2eCms();
  await resetE2eStoreContent();
  // Paginile legale publicate rămase dintr-o rulare întreruptă: schimbă acordul de la comandă.
  await removeE2eLegalVersions();

  // Un proxy de încredere: Next adaugă singur `X-Forwarded-For` (IP-ul socketului) când lipsește, iar
  // testele trimit propriul antet ca să aibă IP-uri distincte (limitele pe IP nu se amestecă).
  await setTestSetting(process.env["TEST_DATABASE_URL"], "auth.trustedProxyHops", 1);
  // Limita de înregistrări pe IP (100 = maximul din registru) nu trebuie să fie un plafon al suitei: fiecare
  // înregistrare din teste trimite un `X-Forwarded-For` propriu (`uniqueClientIp()`, verificat de
  // `test/architecture/e2e-signup-ip.architecture.test.ts`). Fără el, toate conturile ar împărți coșul
  // `register-ip:::1`, iar o rulare curată (100 de conturi) ar fi fix la limită: orice reîncercare dă 429.
  // Limita în sine se testează separat, în teste unitare.
  await setTestSetting(process.env["TEST_DATABASE_URL"], "auth.registerMaxAttempts", 100);
  // Conectările din browser (formularul de login, folosit de aproape toate testele) pornesc toate de la ACELAȘI IP (socketul
  // local; testele nu pot seta `X-Forwarded-For` în browser). Ritmul pe adresă (implicit 60/minut) și blocarea pe adresă
  // (30 de eșecuri) ar îneca suita: aici se ridică la maxim. Politica în sine se testează pe Redis real, în teste de integrare.
  await setTestSetting(process.env["TEST_DATABASE_URL"], "auth.loginRatePerMinutePerIp", 100_000);
  await setTestSetting(process.env["TEST_DATABASE_URL"], "auth.loginIpMaxAttempts", 10_000);
  // Comutatorul «2FA obligatorie» rămas pornit dintr-o rulare întreruptă ar bloca orice cont de admin din teste.
  await setTestSetting(process.env["TEST_DATABASE_URL"], "auth.requireAdminTwoFactor", false);
  // Contoarele de limitare ale unei rulări anterioare nu trebuie să le afecteze pe cele ale acesteia.
  await clearE2eRateLimits();

  // Scripturile citesc DATABASE_URL și REDIS_URL din mediu, deci primesc explicit bazele de TEST
  // (niciodată cele din .env).
  const testEnv = {
    ...process.env,
    DATABASE_URL: process.env["TEST_DATABASE_URL"] ?? "",
    REDIS_URL: process.env["TEST_REDIS_URL"] ?? "",
  };
  // Seed-ul de pachet (roluri, permisiuni, setări implicite, flag-uri oprite): idempotent.
  execSync("node --import tsx packages/core/scripts/seed.ts", {
    cwd: process.cwd(),
    env: testEnv,
    stdio: "pipe",
  });
  // Trimiterea emailurilor spre Mailpit (SMTP localhost:1025), ca testele cu email să ajungă la el. `E2E_SMTP_PORT` (cu
  // `MAILPIT_URL`) îndreaptă rularea spre alt Mailpit, când cel de dezvoltare nu trebuie atins.
  const smtpPort = Number(process.env["E2E_SMTP_PORT"] ?? 1025);
  execSync(`node --import tsx packages/core/scripts/dev-mail.ts --port ${smtpPort}`, {
    cwd: process.cwd(),
    env: testEnv,
    stdio: "pipe",
  });
}
