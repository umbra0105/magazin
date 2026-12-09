import { Client } from "pg";
import { assertTestDatabase } from "../../../test/support/test-env";

/**
 * Șterge utilizatorii creați de testele E2E (emailul `e2e-<id>@example.test`) din baza de TEST;
 * conturile, sesiunile și rolurile lor dispar în cascadă. Refuză orice bază fără „test” în nume.
 */
export async function cleanupE2eUsers(databaseUrl: string | undefined): Promise<number> {
  assertTestDatabase(databaseUrl);
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    // Produsele de test (slug `e2e-…`) referă fișiere media (FK Restrict): se șterg ÎNAINTEA fișierelor.
    await client.query(`delete from product where slug like 'e2e-%'`);
    // Categoriile și brandurile de test (slug `e2e-…`) pot referi fișiere media (FK Restrict): se șterg
    // înaintea fișierelor. Categoriile se șterg frunzele întâi (părintele e Restrict).
    for (let i = 0; i < 6; i++) {
      const gone = await client.query(
        `delete from category c where c.slug like 'e2e-%' and not exists (select 1 from category k where k."parentId" = c.id)`,
      );
      if ((gone.rowCount ?? 0) === 0) break;
    }
    await client.query(`delete from brand where slug like 'e2e-%'`);
    // Paginile de conținut de test (adresă `e2e-…`) și cele care folosesc fișiere ale conturilor de test: și ele țin
    // fișierul cu Restrict (pagina de start, dacă se șterge aici, o pune la loc seed-ul rulării următoare).
    await client.query(
      `delete from page where slug like 'e2e-%' or id in (
         select p."pageId" from page_media p join media m on m.id = p."mediaId"
         where m."uploadedById" in (select id from "user" where email like 'e2e-%@example.test'))`,
    );
    // Blocurile salvate de test (nume `e2e-…`) și cele care folosesc fișiere ale conturilor de test (tot Restrict).
    await client.query(
      `delete from block_preset where name like 'e2e-%' or id in (
         select b."presetId" from block_preset_media b join media m on m.id = b."mediaId"
         where m."uploadedById" in (select id from "user" where email like 'e2e-%@example.test'))`,
    );
    // Fișierele media încărcate de conturile de test (rândurile; obiectele stau în directorul
    // temporar al E2E, șters de global-teardown) și folderele rămase goale cu prefixul testelor.
    await client.query(
      `delete from media where "uploadedById" in (select id from "user" where email like 'e2e-%@example.test')`,
    );
    await client.query(
      `delete from media_folder f where f.name like 'Produse %' and not exists (select 1 from media m where m."folderId" = f.id) and not exists (select 1 from media_folder c where c."parentId" = f.id)`,
    );
    // retururile clientului refera contul cu RESTRICT (Faza 14): se șterg înainte; wishlist-ul, adresele și preferințele pleacă în cascadă
    await client.query(
      `delete from return_request where "userId" in (select id from "user" where email like 'e2e-%@example.test')`,
    );
    // punctele de loialitate (Faza 15b): contul de puncte ține clientul cu RESTRICT; ștergerea contului ia în cascadă
    // registrul și loturile lui (rândurile registrului nu se pot șterge direct)
    await client.query(
      `delete from loyalty_account where "customerId" in (select id from "user" where email like 'e2e-%@example.test')`,
    );
    // recenziile, cererile și dezabonările de recenzii (Faza 17b) țin clientul cu RESTRICT
    for (const table of ["review", "review_request", "review_request_opt_out"]) {
      await client.query(
        `delete from ${table} where "customerId" in (select id from "user" where email like 'e2e-%@example.test')`,
      );
    }
    const result = await client.query(`delete from "user" where email like 'e2e-%@example.test'`);
    return result.rowCount ?? 0;
  } finally {
    await client.end();
  }
}

/**
 * Scrie o setare în baza de TEST (aceeași formă ca `Setting`: key, group, value JSON). Folosit de
 * global setup-ul E2E (ex. `auth.trustedProxyHops`), înaintea seed-ului care invalidează cache-urile.
 */
export async function setTestSetting(
  databaseUrl: string | undefined,
  key: string,
  value: unknown,
): Promise<void> {
  assertTestDatabase(databaseUrl);
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(
      `insert into setting (key, "group", value, "updatedAt") values ($1, $2, $3::jsonb, now())
       on conflict (key) do update set value = excluded.value, "updatedAt" = now()`,
      [key, key.split(".")[0], JSON.stringify(value)],
    );
  } finally {
    await client.end();
  }
}
