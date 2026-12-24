import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { inRolledBackTransaction as rolledBack, type TestTx } from "../test-utils/rollback";
import { ensureAppDbRole } from "./db-roles";

/**
 * Utilizatorul de bază de date al aplicației (Faza 21): scrie tot ce scrie magazinul, dar nu poate modifica, șterge sau goli
 * jurnalul de audit, nici schimba schema. Totul într-o tranzacție anulată: rolul de probă nu rămâne în server.
 */
const db = getDb();
const PASSWORD = "parolaDeProba0123456789abcdef";

/** Eroarea unei comenzi, fără să strice tranzacția (un punct de salvare în jurul ei). */
async function refusal(tx: TestTx, sql: string): Promise<string> {
  await tx.$executeRawUnsafe("SAVEPOINT refuz");
  try {
    await tx.$executeRawUnsafe(sql);
    await tx.$executeRawUnsafe("RELEASE SAVEPOINT refuz");
    return "";
  } catch (error) {
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT refuz");
    return String(error);
  }
}

const roleName = () => `ecom_app_test_${Math.random().toString(36).slice(2, 10)}`;

describe("utilizatorul de bază de date al aplicației", () => {
  afterAll(async () => {
    await db.$disconnect();
  });

  it("scrie datele magazinului și audit, dar nu poate modifica, șterge sau goli jurnalul și nici schema", async () => {
    const role = roleName();
    const result = await rolledBack(db, async (tx) => {
      await ensureAppDbRole(tx, { role, password: PASSWORD });
      // a doua rulare (la fiecare pornire a stivei) nu dă eroare
      await ensureAppDbRole(tx, { role, password: PASSWORD });
      await tx.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`);

      const allowed = [
        await refusal(
          tx,
          `insert into setting (key, "group", value, "updatedAt") values ('proba.rol', 'proba', '1'::jsonb, now())`,
        ),
        await refusal(tx, `update setting set value = '2'::jsonb where key = 'proba.rol'`),
        await refusal(tx, `delete from setting where key = 'proba.rol'`),
        await refusal(
          tx,
          `insert into audit_log (id, action, entity, "createdAt") values ('proba-rol', 'a', 'e', now())`,
        ),
        await refusal(tx, `select * from audit_log limit 1`),
        await refusal(tx, `select * from _prisma_migrations limit 1`),
      ];
      const refused = {
        update: await refusal(tx, `update audit_log set action = 'x' where id = 'proba-rol'`),
        delete: await refusal(tx, `delete from audit_log where id = 'proba-rol'`),
        truncate: await refusal(tx, `truncate audit_log`),
        trigger: await refusal(tx, `alter table audit_log disable trigger user`),
        drop: await refusal(tx, `drop table setting`),
        migrations: await refusal(tx, `delete from _prisma_migrations`),
      };
      return { allowed, refused };
    });

    expect(result.allowed).toEqual(["", "", "", "", "", ""]);
    for (const [operation, message] of Object.entries(result.refused)) {
      expect(message, operation).toMatch(/permission denied|must be owner/);
    }
  });

  it("primește drepturi și pe tabelele și secvențele create după el (migrările următoare)", async () => {
    const role = roleName();
    const result = await rolledBack(db, async (tx) => {
      await ensureAppDbRole(tx, { role, password: PASSWORD });
      await tx.$executeRawUnsafe(`create table proba_rol_noua (id serial primary key, x int)`);
      await tx.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`);
      return refusal(tx, `insert into proba_rol_noua (x) values (1)`);
    });
    expect(result).toBe("");
  });

  it("refuză un nume de rol sau o parolă care ar putea ieși din comandă", async () => {
    await rolledBack(db, async (tx) => {
      await expect(ensureAppDbRole(tx, { role: 'a"; drop', password: PASSWORD })).rejects.toThrow(
        /rol/,
      );
      await expect(
        ensureAppDbRole(tx, { role: roleName(), password: "x'; drop table setting; --" }),
      ).rejects.toThrow(/parol/i);
      await expect(ensureAppDbRole(tx, { role: roleName(), password: "scurta" })).rejects.toThrow(
        /parol/i,
      );
    });
  });
});
