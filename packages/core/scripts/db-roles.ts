/**
 * Utilizatorul de bază de date al aplicației (Faza 21), rulat de serviciul `migrate` după `migrate deploy`, cu proprietarul
 * bazei. Parola vine din `APP_DB_PASSWORD` (generată de `install.sh`); nu se afișează.
 */
import { APP_DB_ROLE, ensureAppDbRole } from "../src/system/db-roles";
import { getDb, loadRootEnv } from "./_runtime";

loadRootEnv();
const db = getDb();

try {
  const password = process.env["APP_DB_PASSWORD"];
  if (!password) throw new Error("APP_DB_PASSWORD lipsește din mediu.");
  await db.$transaction((tx) => ensureAppDbRole(tx, { password }));
  console.log(`utilizatorul bazei pentru aplicație («${APP_DB_ROLE}») are drepturile la zi`);
} catch (error) {
  // mesajul unei erori de SQL poate conține comanda (cu parola): se scrie doar codul
  const code = (error as { code?: unknown }).code;
  console.error(
    code === undefined && error instanceof Error
      ? error.message
      : `Nu am putut pregăti utilizatorul bazei (cod ${String(code)}).`,
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
