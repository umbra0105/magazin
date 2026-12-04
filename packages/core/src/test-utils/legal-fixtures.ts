import type { PrismaClient } from "@ecom/db";
import { isTestDatabaseName } from "../../../../test/support/test-env";
import type { TestTx } from "./rollback";

/**
 * Golirea versiunilor paginilor legale, DOAR pentru teste (decizia utilizatorului, 2026-12-03). O versiune publicată nu se
 * poate șterge (trigger), iar testele care publică și comit date ar lăsa baza de test cu pagini publicate pentru toate
 * celelalte teste. Golirea întregii tabele nu pornește triggerul de rând, deci niciun trigger nu se oprește. Garda refuză
 * orice bază al cărei nume nu conține «test» ca segment. Testul de arhitectură `legal-versions` interzice operația în orice
 * alt loc.
 */
export async function wipeLegalVersions(db: PrismaClient | TestTx): Promise<void> {
  const rows = await db.$queryRaw<Array<{ name: string }>>`select current_database() as name`;
  const name = rows[0]?.name ?? "";
  if (!isTestDatabaseName(name)) {
    throw new Error(
      `REFUZ să golesc versiunile paginilor legale pe baza «${name}»: numele ei nu conține «test» ca segment`,
    );
  }
  await db.$executeRawUnsafe('TRUNCATE TABLE "legal_document_version"');
}
