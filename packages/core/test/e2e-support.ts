import { createHash, randomBytes } from "node:crypto";
import { Client } from "pg";
import { Redis } from "ioredis";
import {
  assertTestDatabase,
  assertTestRedis,
  isTestDatabaseName,
} from "../../../test/support/test-env";

/**
 * Ajutoare pentru testele E2E, care pregătesc starea direct în baza de TEST (după ce conturile se
 * creează prin API-ul real): rol, email verificat, vârsta sesiunii, flag-uri. Fiecare funcție
 * refuză să ruleze fără baza/Redis-ul de test (aceeași gardă ca la integrare). Fără `import.meta`,
 * ca să poată fi încărcat și de Playwright (CommonJS).
 */

const dbUrl = (): string => {
  const url = process.env["TEST_DATABASE_URL"];
  assertTestDatabase(url);
  return url;
};

const redisUrl = (): string => {
  const url = process.env["TEST_REDIS_URL"];
  assertTestRedis(url);
  return url;
};

async function withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: dbUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function withRedis<T>(fn: (redis: Redis) => Promise<T>): Promise<T> {
  const redis = new Redis(redisUrl());
  try {
    return await fn(redis);
  } finally {
    redis.disconnect();
  }
}

/** Marchează emailul ca verificat și (opțional) atribuie un rol de sistem (`owner`, `support`, …). */
export async function promoteE2eUser(email: string, roleKey: string | null): Promise<void> {
  await withClient(async (db) => {
    const user = await db.query(
      `update "user" set "emailVerified" = true where email = $1 returning id`,
      [email],
    );
    const userId = user.rows[0]?.id as string | undefined;
    if (!userId) throw new Error(`Utilizatorul de test ${email} nu există`);
    if (roleKey) {
      const role = await db.query(`select id from role where key = $1`, [roleKey]);
      const roleId = role.rows[0]?.id as string | undefined;
      if (!roleId) throw new Error(`Rolul ${roleKey} nu există în baza de test (seed lipsă?)`);
      await db.query(
        `insert into user_role ("userId", "roleId") values ($1, $2) on conflict do nothing`,
        [userId, roleId],
      );
    }
  });
}

/**
 * „Îmbătrânește” sesiunile unui utilizator cu `hours` ore (createdAt în DB) și șterge copiile din
 * cache-ul Redis al sesiunilor, ca următoarea cerere să citească vârsta nouă din DB.
 */
export async function ageE2eSessions(email: string, hours: number): Promise<number> {
  const tokens = await withClient(async (db) => {
    const result = await db.query(
      `update session set "createdAt" = now() - ($2 || ' hours')::interval
       where "userId" = (select id from "user" where email = $1) returning token, "userId"`,
      [email, String(hours)],
    );
    return result.rows as { token: string; userId: string }[];
  });
  await withRedis(async (redis) => {
    for (const { token, userId } of tokens) {
      await redis.del(`ecom:auth:${token}`, `ecom:auth:active-sessions-${userId}`);
    }
  });
  return tokens.length;
}

/** Face expirat tokenul de verificare al emailului unui utilizator (expiresAt în trecut). */
export async function expireE2eVerificationToken(email: string): Promise<number> {
  return withClient(async (db) => {
    const result = await db.query(
      `update verification set "expiresAt" = now() - interval '1 minute'
       where identifier = 'ecom:verify-email:' || (select id from "user" where email = $1)`,
      [email],
    );
    return result.rowCount ?? 0;
  });
}

/** Emailul utilizatorului e verificat? (pentru aserțiuni în teste). */
export async function isE2eUserVerified(email: string): Promise<boolean> {
  return withClient(async (db) => {
    const result = await db.query(`select "emailVerified" as v from "user" where email = $1`, [
      email,
    ]);
    return result.rows[0]?.v === true;
  });
}

/** Pornește/oprește un flag de funcționalitate și invalidează cache-ul lui. */
export async function setE2eFeatureFlag(key: string, enabled: boolean): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `insert into feature_flag (key, enabled, "updatedAt") values ($1, $2, now())
       on conflict (key) do update set enabled = excluded.enabled, "updatedAt" = now()`,
      [key, enabled],
    );
  });
  await withRedis((redis) => redis.del("ecom:feature-flags:v1"));
}

/** Șterge contoarele de limitare (`ecom:rl:*`) din Redis-ul de TEST, ca o rulare să nu o moștenească pe alta. */
export async function clearE2eRateLimits(): Promise<number> {
  return withRedis(async (redis) => {
    let removed = 0;
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(cursor, "MATCH", "ecom:rl:*", "COUNT", 200);
      cursor = next;
      if (keys.length > 0) removed += await redis.del(...keys);
    } while (cursor !== "0");
    return removed;
  });
}

/**
 * Inserează un rând `Media` fără fișiere reale, cu starea dată (`pending`, `failed`…), încărcat de
 * contul de test `email`: pentru testele care verifică ce NU trebuie să apară (ex. în selector).
 * Rândul se șterge la teardown (după `uploadedById`). Întoarce id-ul.
 */
export async function insertE2eMedia(
  email: string,
  options: { name: string; status: "pending" | "processing" | "failed" | "ready" },
): Promise<string> {
  return withClient(async (db) => {
    const user = await db.query(`select id from "user" where email = $1`, [email]);
    const userId = user.rows[0]?.id as string | undefined;
    if (!userId) throw new Error(`Utilizatorul de test ${email} nu există`);
    const id = `e2e${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
    await db.query(
      `insert into media (id, status, mime, "sizeBytes", width, height, checksum, "originalName",
         "storageKey", variants, alt, tags, "uploadedById", "createdAt", "updatedAt")
       values ($1, $2, 'image/png', 100, 10, 10, $3, $4, $5, '[]'::jsonb, '', '{}', $6, now(), now())`,
      [
        id,
        options.status,
        "e".repeat(64),
        options.name,
        `public/media/e2e-fake-${id}/original.png`,
        userId,
      ],
    );
    return id;
  });
}

/**
 * Creează un produs de test (slug `e2e-<sufix>`) care referă fișierul media cu numele original dat
 * (cel încărcat în test), ca ștergerea lui din bibliotecă să fie refuzată. Returnează slug-ul.
 */
export async function attachMediaToE2eProduct(
  originalName: string,
  title: string,
  slugSuffix: string,
): Promise<string> {
  const slug = `e2e-${slugSuffix}`;
  trackedProducts.add(slug);
  await withClient(async (db) => {
    const media = await db.query(
      `select id from media where "originalName" = $1 order by "createdAt" desc limit 1`,
      [originalName],
    );
    const mediaId = media.rows[0]?.id as string | undefined;
    if (!mediaId) throw new Error(`Fișierul media „${originalName}” nu există în baza de test`);
    const product = await db.query(
      `insert into product (id, slug, title, "updatedAt") values (gen_random_uuid()::text, $1, $2, now()) returning id`,
      [slug, title],
    );
    await db.query(
      `insert into product_media (id, "productId", "mediaId", position) values (gen_random_uuid()::text, $1, $2, 0)`,
      [product.rows[0]?.id as string, mediaId],
    );
  });
  return slug;
}

/**
 * Produsele, categoriile și brandurile de test create de ACEST worker. Playwright rulează fișierele în
 * workeri paraleli, pe aceeași bază: o curățare „toate `e2e-%`” ar șterge datele unui test care încă
 * rulează în alt worker. Fiecare ajutor care creează date le înregistrează aici; curățarea șterge
 * doar ce a creat workerul propriu.
 */
const trackedProducts = new Set<string>();
const trackedCategories = new Set<string>();
const trackedBrands = new Set<string>();

/** Înregistrează un produs creat prin interfață (nu printr-un ajutor), ca să fie curățat la final. */
export function trackE2eProduct(slug: string): void {
  trackedProducts.add(slug);
}

/**
 * Șterge produsele de test create de acest worker (slug `e2e-…`); legăturile lor media dispar în
 * cascadă. Nu atinge produsele altor workeri.
 */
export async function removeE2eProducts(): Promise<number> {
  const slugs = [...trackedProducts];
  trackedProducts.clear();
  if (slugs.length === 0) return 0;
  return withClient(async (db) => {
    const result = await db.query(`delete from product where slug = any($1::text[])`, [slugs]);
    return result.rowCount ?? 0;
  });
}

/**
 * Leagă un produs de test (slug `e2e-<sufix>`) de categoria cu adresa dată (creată în test, cu slug
 * `e2e-…`), ca ștergerea categoriei să fie refuzată cu numărul de produse.
 */
export async function attachProductToE2eCategory(
  categorySlug: string,
  title: string,
  slugSuffix: string,
): Promise<void> {
  trackedProducts.add(`e2e-${slugSuffix}`);
  await withClient(async (db) => {
    const category = await db.query(`select id from category where slug = $1 limit 1`, [
      categorySlug,
    ]);
    const categoryId = category.rows[0]?.id as string | undefined;
    if (!categoryId) throw new Error(`Categoria „${categorySlug}” nu există în baza de test`);
    const product = await db.query(
      `insert into product (id, slug, title, "updatedAt") values (gen_random_uuid()::text, $1, $2, now()) returning id`,
      [`e2e-${slugSuffix}`, title],
    );
    await db.query(
      `insert into product_category ("productId", "categoryId", "isPrimary") values ($1, $2, false)`,
      [product.rows[0]?.id as string, categoryId],
    );
  });
}

/** Leagă un produs de test (slug `e2e-<sufix>`) de brandul cu adresa dată (creat în test). */
export async function attachProductToE2eBrand(
  brandSlug: string,
  title: string,
  slugSuffix: string,
): Promise<void> {
  trackedProducts.add(`e2e-${slugSuffix}`);
  await withClient(async (db) => {
    const brand = await db.query(`select id from brand where slug = $1 limit 1`, [brandSlug]);
    const brandId = brand.rows[0]?.id as string | undefined;
    if (!brandId) throw new Error(`Brandul „${brandSlug}” nu există în baza de test`);
    await db.query(
      `insert into product (id, slug, title, "brandId", "updatedAt") values (gen_random_uuid()::text, $1, $2, $3, now())`,
      [`e2e-${slugSuffix}`, title, brandId],
    );
  });
}

/**
 * Publică în vitrină un produs de test (activ, o variantă, în stoc, brand și categorie proprii, `e2e-…`) cu fișierul media
 * încărcat în test (după numele original). Pentru testele vitrinei cu imagini REALE (procesate, în storage). Întoarce adresele.
 */
export async function publishE2eStorefrontProduct(
  originalName: string,
  tag: string,
): Promise<{ productSlug: string; categoryPath: string; title: string }> {
  const productSlug = `e2e-vitrina-${tag}`;
  const categorySlug = `e2e-cat-${tag}`;
  const brandSlug = `e2e-brand-${tag}`;
  const title = `Produs vitrină ${tag}`;
  trackedProducts.add(productSlug);
  trackedCategories.add(categorySlug);
  trackedBrands.add(brandSlug);
  await withClient(async (db) => {
    const media = await db.query(
      `select id from media where "originalName" = $1 and status = 'ready' order by "createdAt" desc limit 1`,
      [originalName],
    );
    const mediaId = media.rows[0]?.id as string | undefined;
    if (!mediaId) throw new Error(`Fișierul media „${originalName}” nu e procesat în baza de test`);
    const category = await db.query(
      `insert into category (id, name, slug, path, depth, "sortOrder", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, $2, 0, 0, now()) returning id`,
      [`E2E Categorie ${tag}`, categorySlug],
    );
    const brand = await db.query(
      `insert into brand (id, name, slug, "updatedAt") values (gen_random_uuid()::text, $1, $2, now()) returning id`,
      [`E2E Brand ${tag}`, brandSlug],
    );
    const product = await db.query(
      `insert into product (id, slug, title, status, "manageStock", "stockStatus", "brandId", "publishedAt", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, 'active', false, 'instock', $3, now(), now()) returning id`,
      [productSlug, title, brand.rows[0]?.id as string],
    );
    const productId = product.rows[0]?.id as string;
    await db.query(
      `insert into product_variant (id, "productId", sku, price, "isDefault", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, 12345, true, now())`,
      [productId, `E2E-VITRINA-${tag}`.toUpperCase()],
    );
    await db.query(
      `insert into product_media (id, "productId", "mediaId", position) values (gen_random_uuid()::text, $1, $2, 0)`,
      [productId, mediaId],
    );
    await db.query(
      `insert into product_category ("productId", "categoryId", "isPrimary") values ($1, $2, true)`,
      [productId, category.rows[0]?.id as string],
    );
  });
  return { productSlug, categoryPath: categorySlug, title };
}

/** Prețul de achiziție pus pe produsele de probă: valoare-santinelă, căutată în paginile randate. */
export const E2E_COST_SENTINEL = 777777;

/**
 * Creează `count` produse de probă (slug `e2e-<tag>-NN`, titlu „E2E <tag> Produs NN”, SKU
 * `E2E-<TAG>-NN`), fiecare cu o variantă care are preț de achiziție `E2E_COST_SENTINEL`. Starea:
 * `active` din 3 în 3, altfel `draft`. Se șterg la teardown (slug `e2e-…`). Întoarce titlurile.
 */
export async function seedE2eProducts(tag: string, count: number): Promise<string[]> {
  const titles: string[] = [];
  await withClient(async (db) => {
    for (let n = 1; n <= count; n++) {
      const nn = String(n).padStart(2, "0");
      trackedProducts.add(`e2e-${tag}-${nn}`);
      const title = `E2E ${tag} Produs ${nn}`;
      titles.push(title);
      const product = await db.query(
        `insert into product (id, slug, title, status, "updatedAt")
         values (gen_random_uuid()::text, $1, $2, $3, now() - ($4 || ' minutes')::interval) returning id`,
        [`e2e-${tag}-${nn}`, title, n % 3 === 0 ? "active" : "draft", String(n)],
      );
      await db.query(
        `insert into product_variant (id, "productId", sku, price, "costPrice", "costPriceDate", position, "isDefault", "updatedAt")
         values (gen_random_uuid()::text, $1, $2, $3, $4, now(), 0, true, now())`,
        [
          product.rows[0]?.id as string,
          `E2E-${tag.toUpperCase()}-${nn}`,
          10000 + n * 100,
          E2E_COST_SENTINEL,
        ],
      );
    }
  });
  return titles;
}

/** Pune data ultimei schimbări a unui produs de probă (data «Actualizat» din lista de produse). */
export async function setE2eProductUpdatedAt(slug: string, at: Date): Promise<void> {
  await withClient(async (db) => {
    // coloana e `timestamp` fără fus, în UTC
    const result = await db.query(`update product set "updatedAt" = $1 where slug = $2`, [
      at.toISOString().slice(0, -1),
      slug,
    ]);
    if (result.rowCount !== 1) throw new Error(`Produsul de test ${slug} nu există`);
  });
}

/**
 * Scrie DIRECT în bază descrierea unui produs de probă (ocolind serviciul, ca să simuleze o valoare veche sau ostilă rămasă) și,
 * opțional, legăturile ei cu fișiere media. Folosit de testele care verifică ce ajunge în pagină, nu cum se salvează.
 */
export async function setE2eProductDescription(
  slug: string,
  html: string,
  mediaIds: readonly string[] = [],
): Promise<void> {
  await withClient(async (db) => {
    const product = await db.query(
      `update product set description = $1 where slug = $2 returning id`,
      [html, slug],
    );
    const id = product.rows[0]?.id as string | undefined;
    if (!id) throw new Error(`Produsul de test ${slug} nu există`);
    for (const mediaId of mediaIds) {
      await db.query(
        `insert into product_description_media ("productId", "mediaId") values ($1, $2) on conflict do nothing`,
        [id, mediaId],
      );
    }
  });
}

/**
 * Scrie direct, în baza de test, descrierea produsului cu varianta `sku` (FĂRĂ eveniment de audit: simulează o descriere
 * schimbată în afara aplicației, deci ultimul eveniment rămâne cel al importului). Doar pentru fixture-urile Woo.
 */
export async function setE2eDescriptionBySku(sku: string, html: string): Promise<void> {
  await withClient(async (db) => {
    const result = await db.query(
      `update product set description = $1 where id = (select "productId" from product_variant where sku = $2)`,
      [html, sku],
    );
    if (result.rowCount !== 1) throw new Error(`Produsul de test cu SKU ${sku} nu există`);
  });
}

/** Id-urile fișierelor media legate de descrierea unui produs de probă (`product_description_media`), sortate. */
export async function readE2eDescriptionMediaIds(slug: string): Promise<string[]> {
  return withClient(async (db) => {
    const result = await db.query(
      `select d."mediaId" as id from product_description_media d join product p on p.id = d."productId"
       where p.slug = $1 order by d."mediaId"`,
      [slug],
    );
    return result.rows.map((row: { id: string }) => row.id);
  });
}

/** Descrierea salvată a unui produs de probă, citită direct din bază. */
export async function readE2eProductDescription(slug: string): Promise<string | null> {
  return withClient(async (db) => {
    const result = await db.query(`select description from product where slug = $1`, [slug]);
    return (result.rows[0]?.description as string | null | undefined) ?? null;
  });
}

/**
 * Creează o categorie și un brand de probă (adresa `e2e-…`), pentru testele editorului de produs.
 * Se șterg cu `removeE2eCatalogRefs` (după produse). Întoarce numele afișate.
 */
export async function seedE2eCatalogRefs(
  tag: string,
): Promise<{ categoryName: string; brandName: string }> {
  const categoryName = `E2E Categorie ${tag}`;
  const brandName = `E2E Brand ${tag}`;
  trackedCategories.add(`e2e-cat-${tag}`);
  trackedBrands.add(`e2e-brand-${tag}`);
  await withClient(async (db) => {
    await db.query(
      `insert into category (id, name, slug, path, depth, "sortOrder", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, $2, 0, 0, now())`,
      [categoryName, `e2e-cat-${tag}`],
    );
    await db.query(
      `insert into brand (id, name, slug, "updatedAt")
       values (gen_random_uuid()::text, $1, $2, now())`,
      [brandName, `e2e-brand-${tag}`],
    );
  });
  return { categoryName, brandName };
}

/** Șterge categoriile și brandurile de probă create de acest worker (după produse, ca FK-urile să nu blocheze). */
export async function removeE2eCatalogRefs(): Promise<void> {
  const categories = [...trackedCategories];
  const brands = [...trackedBrands];
  trackedCategories.clear();
  trackedBrands.clear();
  await withClient(async (db) => {
    if (categories.length > 0) {
      // copiii categoriilor de probă (arbore) se șterg întâi: părintele are FK Restrict
      await db.query(
        `delete from category where "parentId" in (select id from category where slug = any($1::text[]))`,
        [categories],
      );
      await db.query(
        `delete from product_category where "categoryId" in (select id from category where slug = any($1::text[]))`,
        [categories],
      );
      await db.query(`delete from category where slug = any($1::text[])`, [categories]);
    }
    if (brands.length > 0) {
      await db.query(`delete from brand where slug = any($1::text[])`, [brands]);
    }
  });
}

/** Rânduri din jurnalul de audit pentru un produs (acțiune + rezultat), cele mai vechi primele. */
export async function readE2eProductAudit(
  productSlug: string,
): Promise<{ action: string; outcome: string }[]> {
  return withClient(async (db) => {
    const result = await db.query(
      `select a.action, a.outcome from audit_log a
       where a."entityId" in (select id from product where slug = $1)
          or a."entityId" in (select v.id from product_variant v join product p on p.id = v."productId" where p.slug = $1)
       order by a."createdAt" asc`,
      [productSlug],
    );
    return result.rows as { action: string; outcome: string }[];
  });
}

/** Valorile de bază ale unui produs de probă, citite direct din bază (pentru aserțiuni). */
export async function readE2eProduct(slug: string): Promise<{
  title: string;
  status: string;
  price: number | null;
  salePrice: number | null;
  warrantyMonths: number | null;
  categoryNames: string[];
  mediaNames: string[];
} | null> {
  return withClient(async (db) => {
    const product = await db.query(`select id, title, status from product where slug = $1`, [slug]);
    const row = product.rows[0] as { id: string; title: string; status: string } | undefined;
    if (!row) return null;
    const variant = await db.query(
      `select price, "salePrice", "warrantyMonths" from product_variant where "productId" = $1 order by position limit 1`,
      [row.id],
    );
    const categories = await db.query(
      `select c.name from product_category pc join category c on c.id = pc."categoryId" where pc."productId" = $1 order by c.name`,
      [row.id],
    );
    const media = await db.query(
      `select m."originalName" as name from product_media pm join media m on m.id = pm."mediaId"
       where pm."productId" = $1 and pm."variantId" is null order by pm.position`,
      [row.id],
    );
    const v = variant.rows[0] as
      { price: number; salePrice: number | null; warrantyMonths: number | null } | undefined;
    return {
      title: row.title,
      status: row.status,
      price: v?.price ?? null,
      salePrice: v?.salePrice ?? null,
      warrantyMonths: v?.warrantyMonths ?? null,
      categoryNames: categories.rows.map((r: { name: string }) => r.name),
      mediaNames: media.rows.map((r: { name: string }) => r.name),
    };
  });
}

const trackedAttributes = new Set<string>();

/** Înregistrează un atribut creat prin interfață (cod `e2e_…`), ca să fie curățat la final. */
export function trackE2eAttribute(code: string): void {
  trackedAttributes.add(code);
}

/**
 * Șterge atributele de test ale acestui worker, cu valorile lor (după ștergerea produselor). Valorile
 * au FK `Restrict` spre atribut, deci se șterg întâi.
 */
export async function removeE2eAttributes(): Promise<void> {
  const codes = [...trackedAttributes];
  trackedAttributes.clear();
  if (codes.length === 0) return;
  await withClient(async (db) => {
    await db.query(
      `delete from attribute_value where "attributeId" in (select id from attribute where code = any($1::text[]))`,
      [codes],
    );
    await db.query(`delete from attribute where code = any($1::text[])`, [codes]);
  });
}

/** Valorile atributelor unui produs (cod → text/număr exact/da-nu/opțiune), citite direct din bază. */
export async function readE2eAttributeValues(
  productSlug: string,
): Promise<Record<string, string | boolean | null>> {
  return withClient(async (db) => {
    const result = await db.query(
      `select a.code, v."textValue" as text, v."numberValue"::text as number, v."boolValue" as bool, o.value as option
       from attribute_value v
       join attribute a on a.id = v."attributeId"
       left join attribute_option o on o.id = v."optionId"
       where v."productId" = (select id from product where slug = $1)`,
      [productSlug],
    );
    const out: Record<string, string | boolean | null> = {};
    for (const row of result.rows as {
      code: string;
      text: string | null;
      number: string | null;
      bool: boolean | null;
      option: string | null;
    }[]) {
      out[row.code] = row.text ?? row.number ?? row.bool ?? row.option;
    }
    return out;
  });
}

/** Relațiile unui produs ca principal: „tip→titlul asociatului”, în ordinea pozițiilor. */
export async function readE2eRelations(productSlug: string): Promise<string[]> {
  return withClient(async (db) => {
    const result = await db.query(
      `select r.type, p.title from product_relation r
       join product p on p.id = r."relatedProductId"
       where r."productId" = (select id from product where slug = $1)
       order by r.type, r.position`,
      [productSlug],
    );
    return (result.rows as { type: string; title: string }[]).map((r) => `${r.type}→${r.title}`);
  });
}

/** SKU-urile variantelor unui produs de probă, în ordinea afișării. */
export async function readE2eVariantSkus(productSlug: string): Promise<string[]> {
  return withClient(async (db) => {
    const result = await db.query(
      `select sku from product_variant
       where "productId" = (select id from product where slug = $1)
       order by "isDefault" desc, position`,
      [productSlug],
    );
    return (result.rows as { sku: string }[]).map((r) => r.sku);
  });
}

/** Documentele unui produs de probă, citite direct din bază (inclusiv cheia de stocare). */
export async function readE2eDocuments(productSlug: string): Promise<
  {
    id: string;
    title: string;
    type: string;
    mime: string;
    sizeBytes: number;
    storageKey: string;
  }[]
> {
  return withClient(async (db) => {
    const result = await db.query(
      `select d.id, d.title, d.type, d.mime, d."sizeBytes", d."storageKey"
       from product_document d
       where d."productId" = (select id from product where slug = $1)
       order by d.position`,
      [productSlug],
    );
    return result.rows as {
      id: string;
      title: string;
      type: string;
      mime: string;
      sizeBytes: number;
      storageKey: string;
    }[];
  });
}

/** Cheia există în stocarea locală a serverului E2E? (`E2E_STORAGE_DIR`, setat de configul Playwright.) */
export async function e2eStorageFileExists(key: string): Promise<boolean> {
  const { access } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const dir = process.env["E2E_STORAGE_DIR"];
  if (!dir) throw new Error("E2E_STORAGE_DIR lipsește");
  try {
    await access(join(dir, ...key.split("/")));
    return true;
  } catch {
    return false;
  }
}

/** Câte rânduri din `media` au această cheie (documentele NU trebuie să apară în biblioteca media). */
export async function countE2eMediaWithKey(key: string): Promise<number> {
  return withClient(async (db) => {
    const result = await db.query(`select count(*)::int as n from media where "storageKey" = $1`, [
      key,
    ]);
    return (result.rows[0] as { n: number }).n;
  });
}

/** Câmpurile de conformitate ale unui produs de probă. */
export async function readE2eConformity(productSlug: string): Promise<{
  energyClass: string | null;
  eprelUrl: string | null;
  gpsrManufacturerName: string | null;
  gpsrResponsibleName: string | null;
  safetyWarnings: string | null;
} | null> {
  return withClient(async (db) => {
    const result = await db.query(
      `select "energyClass", "eprelUrl", "gpsrManufacturerName", "gpsrResponsibleName", "safetyWarnings"
       from product where slug = $1`,
      [productSlug],
    );
    return (
      (result.rows[0] as {
        energyClass: string | null;
        eprelUrl: string | null;
        gpsrManufacturerName: string | null;
        gpsrResponsibleName: string | null;
        safetyWarnings: string | null;
      }) ?? null
    );
  });
}

/** Rândul media încărcat sub un nume dat (cel mai recent): mărimea originalului curățat și dimensiunile. */
export async function readE2eMediaByName(originalName: string): Promise<{
  id: string;
  status: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  storageKey: string;
} | null> {
  return withClient(async (db) => {
    const result = await db.query(
      `select id, status, "sizeBytes", width, height, "storageKey" from media
       where "originalName" = $1 order by "createdAt" desc limit 1`,
      [originalName],
    );
    return (
      (result.rows[0] as {
        id: string;
        status: string;
        sizeBytes: number;
        width: number | null;
        height: number | null;
        storageKey: string;
      }) ?? null
    );
  });
}

const trackedDiagrams = new Set<string>();

/** Înregistrează o fișă explodată creată prin interfață (după titlu), ca să fie curățată la final. */
export function trackE2eDiagram(title: string): void {
  trackedDiagrams.add(title);
}

/** Șterge fișele de test ale acestui worker (hotspot-urile și asocierile se șterg în cascadă). */
export async function removeE2eDiagrams(): Promise<void> {
  const titles = [...trackedDiagrams];
  trackedDiagrams.clear();
  if (titles.length === 0) return;
  await withClient(async (db) => {
    await db.query(`delete from parts_diagram where title = any($1::text[])`, [titles]);
  });
}

/** O fișă explodată: hotspot-urile (cu produsul ca adresă) și produsele asociate, citite din bază. */
export async function readE2eDiagram(title: string): Promise<{
  id: string;
  hotspots: {
    number: number;
    xBp: number | null;
    yBp: number | null;
    label: string | null;
    productSlug: string | null;
  }[];
  productSlugs: string[];
} | null> {
  return withClient(async (db) => {
    const diagram = await db.query(`select id from parts_diagram where title = $1 limit 1`, [
      title,
    ]);
    const row = diagram.rows[0] as { id: string } | undefined;
    if (!row) return null;
    const hotspots = await db.query(
      `select h.number, h."xBp", h."yBp", h.label, p.slug as "productSlug"
       from parts_diagram_hotspot h left join product p on p.id = h."productId"
       where h."diagramId" = $1 order by h.number`,
      [row.id],
    );
    const products = await db.query(
      `select p.slug from parts_diagram_product l join product p on p.id = l."productId"
       where l."diagramId" = $1 order by p.slug`,
      [row.id],
    );
    return {
      id: row.id,
      hotspots: hotspots.rows as {
        number: number;
        xBp: number | null;
        yBp: number | null;
        label: string | null;
        productSlug: string | null;
      }[],
      productSlugs: (products.rows as { slug: string }[]).map((r) => r.slug),
    };
  });
}

/** Șterge DEFINITIV un produs de probă (nu soft delete), ca să verifice `ON DELETE SET NULL` pe hotspot. */
export async function hardDeleteE2eProduct(slug: string): Promise<void> {
  await withClient(async (db) => {
    await db.query(`delete from product where slug = $1`, [slug]);
  });
}

/**
 * Starea de ciclu de viață a unui produs de probă (după adresă), din bază: stare, coș de gunoi,
 * variantele (cod, EAN, dacă au preț de achiziție), istoricele și identificatorii din magazinul vechi.
 */
export async function readE2eLifecycle(slug: string): Promise<{
  id: string;
  title: string;
  status: string;
  deleted: boolean;
  legacyId: string | null;
  energyClass: string | null;
  variants: { sku: string; ean: string | null; hasCost: boolean; hasCostDate: boolean }[];
  priceHistoryRows: number;
  costHistoryRows: number;
  documentCount: number;
} | null> {
  return withClient(async (db) => {
    const product = await db.query(
      `select id, title, status, "deletedAt", "legacyId", "energyClass" from product where slug = $1`,
      [slug],
    );
    const row = product.rows[0] as
      | {
          id: string;
          title: string;
          status: string;
          deletedAt: Date | null;
          legacyId: string | null;
          energyClass: string | null;
        }
      | undefined;
    if (!row) return null;
    const variants = await db.query(
      `select sku, ean, "costPrice" is not null as "hasCost", "costPriceDate" is not null as "hasCostDate"
       from product_variant where "productId" = $1 order by position`,
      [row.id],
    );
    const price = await db.query(
      `select count(*)::int as n from price_history h join product_variant v on v.id = h."variantId" where v."productId" = $1`,
      [row.id],
    );
    const cost = await db.query(
      `select count(*)::int as n from cost_price_history h join product_variant v on v.id = h."variantId" where v."productId" = $1`,
      [row.id],
    );
    const documents = await db.query(
      `select count(*)::int as n from product_document where "productId" = $1`,
      [row.id],
    );
    return {
      id: row.id,
      title: row.title,
      status: row.status,
      deleted: row.deletedAt !== null,
      legacyId: row.legacyId,
      energyClass: row.energyClass,
      variants: variants.rows as {
        sku: string;
        ean: string | null;
        hasCost: boolean;
        hasCostDate: boolean;
      }[],
      priceHistoryRows: price.rows[0]?.n as number,
      costHistoryRows: cost.rows[0]?.n as number,
      documentCount: documents.rows[0]?.n as number,
    };
  });
}

/** Adaugă ceva de „specific modelului” unui produs de probă, ca duplicarea să probeze că NU se copiază. */
export async function setE2eModelSpecifics(
  slug: string,
  data: { ean: string; energyClass: string; legacyId: string; documentTitle: string },
): Promise<void> {
  await withClient(async (db) => {
    const product = await db.query(
      `update product set "energyClass" = $2, "legacyId" = $3, "eprelUrl" = 'https://eprel.ec.europa.eu/qr/987654'
       where slug = $1 returning id`,
      [slug, data.energyClass, data.legacyId],
    );
    const id = product.rows[0]?.id as string;
    await db.query(`update product_variant set ean = $2 where "productId" = $1`, [id, data.ean]);
    await db.query(
      `insert into product_document (id, "productId", type, title, "storageKey", "originalName", mime, "sizeBytes", language, position, "showInTab", "createdAt", "updatedAt")
       values (gen_random_uuid()::text, $1, 'manual', $2, $3, 'manual.pdf', 'application/pdf', 10, 'ro', 0, true, now(), now())`,
      [
        id,
        data.documentTitle,
        `private/product-documents/e2e-${Math.random().toString(36).slice(2)}.pdf`,
      ],
    );
  });
}

/**
 * Câte evenimente de audit cu acțiunea dată îi privesc pe produsele cu adresele date: pe entitate
 * (operațiile pe un produs) sau în lista de id-uri a evenimentului agregat (operațiile pe selecție).
 */
export async function countE2eProductAuditEvents(
  action: string,
  productSlugs: readonly string[],
): Promise<number> {
  return withClient(async (db) => {
    const ids = await db.query(`select id from product where slug = any($1::text[])`, [
      [...productSlugs],
    ]);
    const list = ids.rows.map((r: { id: string }) => r.id);
    if (list.length === 0) return 0;
    const result = await db.query(
      `select count(*)::int as n from audit_log a
       where a.action = $1 and a.outcome = 'success'
         and (a."entityId" = any($2::text[])
              or exists (select 1 from unnest($2::text[]) as x(id) where a.after::text like '%"' || x.id || '"%'))`,
      [action, list],
    );
    return result.rows[0]?.n as number;
  });
}

/**
 * Creează o fișă explodată (titlul urmărit pentru curățare) cu un hotspot legat de produsul dat,
 * pe o imagine falsă `ready` încărcată de contul de test. Întoarce id-ul fișei.
 */
export async function seedE2eDiagramWithHotspot(
  ownerEmail: string,
  productSlug: string,
  diagramTitle: string,
): Promise<string> {
  const mediaId = await insertE2eMedia(ownerEmail, {
    name: `e2e-${diagramTitle}.png`,
    status: "ready",
  });
  trackedDiagrams.add(diagramTitle);
  return withClient(async (db) => {
    const product = await db.query(`select id from product where slug = $1`, [productSlug]);
    const productId = product.rows[0]?.id as string;
    const diagram = await db.query(
      `insert into parts_diagram (id, title, "mediaId", "createdAt", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, now(), now()) returning id`,
      [diagramTitle, mediaId],
    );
    const diagramId = diagram.rows[0]?.id as string;
    await db.query(`insert into parts_diagram_product ("diagramId", "productId") values ($1, $2)`, [
      diagramId,
      productId,
    ]);
    await db.query(
      `insert into parts_diagram_hotspot (id, "diagramId", number, "xBp", "yBp", "productId", label)
       values (gen_random_uuid()::text, $1, 7, 2500, 4000, $2, null)`,
      [diagramId, productId],
    );
    return diagramId;
  });
}

/** O variantă de probă după SKU: produsul ei, prețul, categoriile, brandul și dacă are preț de achiziție. */
export async function readE2eVariantBySku(sku: string): Promise<{
  productSlug: string;
  title: string;
  status: string;
  price: number;
  salePrice: number | null;
  ean: string | null;
  categoryNames: string[];
  brandName: string | null;
  hasCost: boolean;
  priceHistoryRows: number;
} | null> {
  return withClient(async (db) => {
    const found = await db.query(
      `select v.id, v.price, v."salePrice", v.ean, v."costPrice" is not null as "hasCost",
              p.id as "productId", p.slug, p.title, p.status, b.name as "brandName"
       from product_variant v
       join product p on p.id = v."productId"
       left join brand b on b.id = p."brandId"
       where lower(v.sku) = lower($1)`,
      [sku],
    );
    const row = found.rows[0] as
      | {
          id: string;
          price: number;
          salePrice: number | null;
          ean: string | null;
          hasCost: boolean;
          productId: string;
          slug: string;
          title: string;
          status: string;
          brandName: string | null;
        }
      | undefined;
    if (!row) return null;
    const categories = await db.query(
      `select c.name from product_category pc join category c on c.id = pc."categoryId"
       where pc."productId" = $1 order by pc."isPrimary" desc, c.name`,
      [row.productId],
    );
    const history = await db.query(
      `select count(*)::int as n from price_history where "variantId" = $1`,
      [row.id],
    );
    return {
      productSlug: row.slug,
      title: row.title,
      status: row.status,
      price: row.price,
      salePrice: row.salePrice,
      ean: row.ean,
      categoryNames: categories.rows.map((r: { name: string }) => r.name),
      brandName: row.brandName,
      hasCost: row.hasCost,
      priceHistoryRows: history.rows[0]?.n as number,
    };
  });
}

/** Evenimentele de audit cu acțiunea dată pe o entitate anume (ex. un import), cele mai vechi primele. */
export async function readE2eAuditByEntity(
  action: string,
  entityId: string,
): Promise<{ outcome: string; after: Record<string, unknown> | null }[]> {
  return withClient(async (db) => {
    const result = await db.query(
      `select outcome, after from audit_log where action = $1 and "entityId" = $2 order by "createdAt" asc`,
      [action, entityId],
    );
    return result.rows as { outcome: string; after: Record<string, unknown> | null }[];
  });
}

/** Starea unui import de produse, citită direct din bază (fără conținutul raportului). */
export async function readE2eImport(importId: string): Promise<{
  status: string;
  storageKey: string | null;
  processedRows: number;
  rowCount: number;
} | null> {
  return withClient(async (db) => {
    const result = await db.query(
      `select status, "storageKey", "processedRows", "rowCount" from product_import where id = $1`,
      [importId],
    );
    return (
      (result.rows[0] as
        | {
            status: string;
            storageKey: string | null;
            processedRows: number;
            rowCount: number;
          }
        | undefined) ?? null
    );
  });
}

const trackedImportFiles = new Set<string>();

/** Înregistrează numele unui fișier de import încărcat în test, ca importul rămas să fie curățat. */
export function trackE2eImportFile(fileName: string): void {
  trackedImportFiles.add(fileName);
}

/** Șterge importurile (rândurile) acestui worker, după numele fișierelor urmărite. */
export async function removeE2eImports(): Promise<void> {
  const names = [...trackedImportFiles];
  trackedImportFiles.clear();
  if (names.length === 0) return;
  await withClient(async (db) => {
    await db.query(`delete from product_import where "fileName" = any($1::text[])`, [names]);
  });
}

/** Evenimentele de audit `product.export` ale unui cont de test (după email), în ordine cronologică. */
export async function readE2eExportAudit(
  actorEmail: string,
): Promise<{ outcome: string; after: Record<string, unknown> | null }[]> {
  return withClient(async (db) => {
    const result = await db.query(
      `select outcome, after from audit_log where action = 'product.export' and "actorLabel" = $1 order by "createdAt" asc`,
      [actorEmail],
    );
    return result.rows as { outcome: string; after: Record<string, unknown> | null }[];
  });
}

/**
 * Șterge TOT ce creează fixture-ul WooCommerce sintetic (`woo-fixture.ts`): produsele după SKU, apoi
 * categoriile (copiii înaintea părinților), brandurile și atributul «material». Rulat înainte și după
 * testele de import WooCommerce, ca un test picat să nu lase resturi.
 */
export async function removeE2eWooFixtureData(): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `delete from product where id in (
         select "productId" from product_variant
         where sku = any($1::text[]) or "legacyId" = any($2::text[])
       ) or "legacyId" = any($2::text[])`,
      [
        ["FIX-101", "00123", "WC-103", "FIX-104", "FIX-VAR-05", "FIX-VAR-075"],
        ["101", "102", "103", "104", "200", "201", "202"],
      ],
    );
    await db.query(`delete from attribute where code = 'material'`);
    await db.query(
      `delete from category where name = any($1::text[]) and not exists (select 1 from category c where c."parentId" = category.id)`,
      [["Pompe de circulație", "Filtre cu nisip", "Accesorii, diverse"]],
    );
    await db.query(
      `delete from category where name = any($1::text[]) and not exists (select 1 from category c where c."parentId" = category.id)`,
      [["Pompe", "Filtrare", "Accesorii"]],
    );
    await db.query(`delete from brand where name = any($1::text[])`, [
      ["Marca Fixture A", "Marca Fixture B"],
    ]);
  });
}

/** Starea produselor create de fixture-ul WooCommerce, citită direct din bază (fără costul). */
export async function readE2eWooFixtureState(): Promise<{
  products: number;
  categories: string[];
  brands: string[];
  firstStatus: string | null;
  firstLegacyId: string | null;
  firstDescription: string | null;
  attribute: { type: string } | null;
  variableOptions: number;
  /** Regula D2: starea de stoc a produselor create din fixture (numărate din cele 5 produse). */
  stock: {
    unmanaged: number;
    inStock: number;
    noUnit: number;
    variantOverrides: number;
    inventoryItems: number;
  };
}> {
  return withClient(async (db) => {
    const first = await db.query(
      `select p.status, p."legacyId", p.description from product p
       join product_variant v on v."productId" = p.id where v.sku = 'FIX-101'`,
    );
    const products = await db.query(
      `select count(distinct "productId")::int as n from product_variant
       where sku = any($1::text[])`,
      [["FIX-101", "00123", "WC-103", "FIX-104", "FIX-VAR-05", "FIX-VAR-075"]],
    );
    const categories = await db.query(
      `select name from category where name = any($1::text[]) order by name`,
      [
        [
          "Pompe",
          "Pompe de circulație",
          "Filtrare",
          "Filtre cu nisip",
          "Accesorii",
          "Accesorii, diverse",
        ],
      ],
    );
    const brands = await db.query(
      `select name from brand where name = any($1::text[]) order by name`,
      [["Marca Fixture A", "Marca Fixture B"]],
    );
    const attribute = await db.query(`select type from attribute where code = 'material'`);
    const options = await db.query(
      `select count(*)::int as n from product_option o
       join product_variant v on v."productId" = o."productId" where v.sku = 'FIX-VAR-05'`,
    );
    const fixtureSkus = ["FIX-101", "00123", "WC-103", "FIX-104", "FIX-VAR-05", "FIX-VAR-075"];
    const stock = await db.query(
      `select
         count(distinct p.id) filter (where p."manageStock" = false)::int as unmanaged,
         count(distinct p.id) filter (where p."stockStatus" = 'instock')::int as in_stock,
         count(distinct p.id) filter (where p."measureUnitId" is null)::int as no_unit,
         count(*) filter (where v."manageStock" is not null or v."stockStatus" is not null
                            or v."measureUnitId" is not null)::int as variant_overrides,
         (select count(*)::int from inventory_item i
            join product_variant iv on iv.id = i."variantId" where iv.sku = any($1::text[])) as items
       from product p join product_variant v on v."productId" = p.id
       where v.sku = any($1::text[])`,
      [fixtureSkus],
    );
    return {
      products: (products.rows[0]?.n as number) ?? 0,
      stock: {
        unmanaged: (stock.rows[0]?.unmanaged as number) ?? 0,
        inStock: (stock.rows[0]?.in_stock as number) ?? 0,
        noUnit: (stock.rows[0]?.no_unit as number) ?? 0,
        variantOverrides: (stock.rows[0]?.variant_overrides as number) ?? 0,
        inventoryItems: (stock.rows[0]?.items as number) ?? 0,
      },
      categories: categories.rows.map((r) => r.name as string),
      brands: brands.rows.map((r) => r.name as string),
      firstStatus: (first.rows[0]?.status as string | undefined) ?? null,
      firstLegacyId: (first.rows[0]?.legacyId as string | null | undefined) ?? null,
      firstDescription: (first.rows[0]?.description as string | null | undefined) ?? null,
      attribute: attribute.rows[0] ? { type: attribute.rows[0].type as string } : null,
      variableOptions: (options.rows[0]?.n as number) ?? 0,
    };
  });
}

/**
 * Inserează un import rămas «în rulare» de ore întregi (un job căzut la mijloc), al contului dat, ca istoricul
 * să-l arate ca întrerupt. Numele fișierului trebuie urmărit cu `trackE2eImportFile` pentru curățare.
 */
export async function insertE2eInterruptedImport(
  userEmail: string,
  fileName: string,
  processedRows: number,
  rowCount: number,
): Promise<string> {
  trackE2eImportFile(fileName);
  return withClient(async (db) => {
    const result = await db.query(
      `insert into product_import (id, "createdById", status, "fileName", format, "sizeBytes", "fileHash",
         "rowCount", "processedRows", "expiresAt", "startedAt", "createdAt", "updatedAt")
       select gen_random_uuid()::text, u.id, 'running', $2, 'csv', 100, repeat('a', 64), $4, $3,
              now() + interval '1 day', now() - interval '3 hours', now() - interval '3 hours',
              now() - interval '2 hours'
       from "user" u where u.email = $1
       returning id`,
      [userEmail, fileName, processedRows, rowCount],
    );
    return result.rows[0]?.id as string;
  });
}

/**
 * Lista de domenii permise pentru importul de imagini (setarea `imageImport.allowedHosts`), scrisă direct în
 * bază, ca din Prisma Studio. `null` o șterge (lista goală = nicio imagine descărcată). Se citește FĂRĂ cache.
 */
export async function setE2eImageHosts(hosts: readonly string[] | null): Promise<void> {
  await withClient(async (db) => {
    if (hosts === null) {
      await db.query(`delete from setting where key = 'imageImport.allowedHosts'`);
      return;
    }
    await db.query(
      `insert into setting (key, "group", value, "updatedAt") values ('imageImport.allowedHosts', 'imageImport', $1::jsonb, now())
       on conflict (key) do update set value = excluded.value, "updatedAt" = now()`,
      [JSON.stringify(hosts)],
    );
  });
}

/** Sarcinile de imagini ale unui import (stare, motiv, gazdă), fără adresele complete. */
export async function readE2eImageTasks(
  importId: string,
): Promise<{ status: string; reason: string | null; host: string }[]> {
  return withClient(async (db) => {
    const result = await db.query(
      `select status, reason, host from product_import_image where "importId" = $1 order by row, position`,
      [importId],
    );
    return result.rows as {
      status: string;
      reason: string | null;
      host: string;
    }[];
  });
}

/** Produsele create de testele de imagini (SKU `IMG-E2E-…`) și fișierele aduse de la adresele lor. */
export async function removeE2eImageData(): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `delete from product where id in (select "productId" from product_variant where sku like 'IMG-E2E-%')`,
    );
    await db.query(
      `delete from media where "sourceHash" is not null and "originalName" like 'e2e-img-%'`,
    );
  });
}

/** Câte produse cu SKU-urile date există. */
export async function countE2eProductsBySku(skus: readonly string[]): Promise<number> {
  return withClient(async (db) => {
    const result = await db.query(
      `select count(distinct "productId")::int as n from product_variant where sku = any($1::text[])`,
      [skus],
    );
    return (result.rows[0]?.n as number) ?? 0;
  });
}

const trackedUnits = new Set<string>();

/** Înregistrează o unitate de măsură creată prin interfață (cod `e2e_…`), ca să fie ștearsă la final. */
export function trackE2eUnit(code: string): void {
  trackedUnits.add(code);
}

/**
 * Șterge unitățile de test create de acest worker. Produsele de test se șterg ÎNAINTE (o unitate folosită nu se șterge);
 * unitățile de sistem nu se ating niciodată.
 */
export async function removeE2eUnits(): Promise<number> {
  const codes = [...trackedUnits];
  trackedUnits.clear();
  if (codes.length === 0) return 0;
  return withClient(async (db) => {
    const result = await db.query(
      `delete from measure_unit where code = any($1::text[]) and "isSystem" = false and code like 'e2e%'`,
      [codes],
    );
    return result.rowCount ?? 0;
  });
}

/** Unitatea de măsură cu codul dat, așa cum e în bază. */
export async function readE2eUnit(code: string): Promise<{
  name: string;
  symbol: string;
  decimals: number;
  smartbillName: string | null;
  isActive: boolean;
  isSystem: boolean;
} | null> {
  return withClient(async (db) => {
    const found = await db.query(
      `select name, symbol, decimals, "smartbillName", "isActive", "isSystem" from measure_unit where code = $1`,
      [code],
    );
    return (found.rows[0] as never) ?? null;
  });
}

/** Configurarea de vânzare a unui produs și a variantelor lui, din bază (unitatea ca COD). */
export async function readE2eProductSale(slug: string): Promise<{
  unit: string | null;
  priceBasis: string;
  saleStep: number | null;
  minSteps: number | null;
  showStepPrice: boolean;
  variants: Array<{
    sku: string;
    saleStep: number | null;
    minSteps: number | null;
    smartbillMode: string | null;
    smartbillUnitName: string | null;
    smartbillRatio: number | null;
  }>;
} | null> {
  return withClient(async (db) => {
    const found = await db.query(
      `select p.id, u.code as unit, p."priceBasis", p."saleStep", p."minSteps", p."showStepPrice"
       from product p left join measure_unit u on u.id = p."measureUnitId" where p.slug = $1`,
      [slug],
    );
    const row = found.rows[0] as
      | {
          id: string;
          unit: string | null;
          priceBasis: string;
          saleStep: number | null;
          minSteps: number | null;
          showStepPrice: boolean;
        }
      | undefined;
    if (!row) return null;
    const variants = await db.query(
      `select sku, "saleStep", "minSteps", "smartbillMode", "smartbillUnitName", "smartbillRatio"
       from product_variant where "productId" = $1 order by position, sku`,
      [row.id],
    );
    return {
      unit: row.unit,
      priceBasis: row.priceBasis,
      saleStep: row.saleStep,
      minSteps: row.minSteps,
      showStepPrice: row.showStepPrice,
      variants: variants.rows as never,
    };
  });
}

/** Creează direct în bază o unitate de măsură de probă (cod `e2e_…`), ștearsă de `removeE2eUnits`. */
export async function seedE2eUnit(input: {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
}): Promise<void> {
  trackedUnits.add(input.code);
  await withClient(async (db) => {
    await db.query(
      `insert into measure_unit (id, code, name, symbol, decimals, "sortOrder", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, $3, $4, 900, now())`,
      [input.code, input.name, input.symbol, input.decimals],
    );
  });
}

/** Adaugă variante (SKU-uri date) unui produs de test, cu prețul primei variante. */
export async function seedE2eVariants(slug: string, skus: readonly string[]): Promise<void> {
  await withClient(async (db) => {
    const found = await db.query(`select id from product where slug = $1`, [slug]);
    const productId = found.rows[0]?.id as string | undefined;
    if (!productId) throw new Error(`Produsul de probă ${slug} nu există`);
    let position = 1;
    for (const sku of skus) {
      await db.query(
        `insert into product_variant (id, "productId", sku, price, position, "isDefault", "updatedAt")
         values (gen_random_uuid()::text, $1, $2, 10000, $3, false, now())`,
        [productId, sku, position++],
      );
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Stoc (Faza 5, punctul 8): produse, poze și roluri pentru testele ecranului `/admin/produse/stoc`
// ---------------------------------------------------------------------------------------------------------------------

export interface E2eStockVariant {
  /** SKU-ul variantei (primește prefixul `E2ESTOC` pentru curățare) */
  sku: string;
  /** Stocul fizic, ca text cu virgulă («100», «17,5»); `null` = fără rând de stoc */
  physical: string | null;
  /** Pragul «stoc mic» propriu al variantei, în pași (lipsă = setarea globală); doar dacă are rând de stoc */
  lowStockSteps?: number;
  /** Pasul variantei (suprascrie produsul) */
  step?: string;
  /** Prețul variantei, în bani (implicit prețul produsului, apoi 1000) */
  price?: number;
}

export interface E2eStockProduct {
  title: string;
  /** Unitatea produsului (creată pentru test, cod `e2e…`); lipsă = «buc» (unitate nulă) */
  unit?: { symbol: string; decimals: number };
  step?: string;
  manageStock?: boolean;
  stockStatus?: "instock" | "outofstock" | "onbackorder";
  allowBackorder?: boolean;
  type?: "physical" | "digital";
  /** Termenul «La comandă» propriu (zile) */
  leadTimeDays?: number;
  /** Denumirea pasului («sac», «rolă») */
  saleStepLabel?: string;
  /** Prețul variantelor, în bani (implicit 1000) */
  price?: number;
  /** La ce se referă prețul: pe unitate (implicit) sau pe pas */
  priceBasis?: "unit" | "step";
  /** «Arată prețul pasului» */
  showStepPrice?: boolean;
  /** Un brand de test (adresa `e2e-stoc-…`, se șterge odată cu produsele), cu termenul lui implicit */
  brand?: { name: string; defaultLeadTimeDays: number | null };
  variants: E2eStockVariant[];
}

const E2E_STOCK_SKU_PREFIX = "E2ESTOC";
const E2E_STOCK_SNAPSHOT = "e2e-stoc";

/** Text cu virgulă → zecimi de miime (ca șir pentru `bigint` din Postgres), fără `float`. */
function e2eTicks(text: string): string {
  const [whole = "0", fraction = ""] = text.trim().split(/[.,]/);
  return BigInt(`${whole}${fraction.padEnd(4, "0").slice(0, 4)}`).toString();
}

/**
 * Creează în baza de test produse cu stoc în depozitul implicit (creat de seed-ul din global-setup). `physicalAsOf` al
 * rândurilor de stoc = `asOfHoursAgo` ore în urmă (null = fără poză aplicată). Întoarce SKU-urile complete, în ordine.
 */
export async function seedE2eStock(
  tag: string,
  products: readonly E2eStockProduct[],
  options: { asOfHoursAgo?: number | null } = {},
): Promise<string[]> {
  const skus: string[] = [];
  await withClient(async (db) => {
    const warehouse = await db.query(`select id from warehouse where "isDefault" limit 1`);
    const warehouseId = warehouse.rows[0]?.id as string | undefined;
    if (!warehouseId) throw new Error("Nu există depozitul implicit în baza de test (seed lipsă?)");
    // orele se trimit ca șiruri ISO (UTC): `pg` ar serializa un `Date` în ora locală a procesului, iar coloanele `timestamp`
    // (fără fus) se citesc ca UTC de Prisma
    const asOf =
      options.asOfHoursAgo === null || options.asOfHoursAgo === undefined
        ? null
        : new Date(Date.now() - options.asOfHoursAgo * 3_600_000);
    for (const [index, product] of products.entries()) {
      let unitId: string | null = null;
      if (product.unit) {
        const unit = await db.query(
          `insert into measure_unit (id, code, name, symbol, decimals, "sortOrder", "updatedAt")
           values (gen_random_uuid()::text, $1, $2, $3, $4, 900, now())
           on conflict (code) do update set code = excluded.code returning id`,
          [
            `e2e${tag}${index}`,
            `Unitate E2E ${tag}${index}`,
            product.unit.symbol,
            product.unit.decimals,
          ],
        );
        unitId = unit.rows[0]?.id as string;
      }
      let brandId: string | null = null;
      if (product.brand) {
        const brand = await db.query(
          `insert into brand (id, slug, name, "defaultLeadTimeDays", "updatedAt")
           values (gen_random_uuid()::text, $1, $2, $3, now()) returning id`,
          [`e2e-stoc-${tag}-b${index}`, product.brand.name, product.brand.defaultLeadTimeDays],
        );
        brandId = brand.rows[0]?.id as string;
      }
      const created = await db.query(
        `insert into product (id, slug, title, type, "manageStock", "stockStatus", "allowBackorder",
                              "measureUnitId", "saleStep", "leadTimeDays", "saleStepLabel", "brandId",
                              "priceBasis", "showStepPrice", "updatedAt")
         values (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, now()) returning id`,
        [
          `e2e-stoc-${tag}-${index}`,
          product.title,
          product.type ?? "physical",
          product.manageStock ?? true,
          product.stockStatus ?? "instock",
          product.allowBackorder ?? false,
          unitId,
          product.step ? Number.parseInt(e2eTicks(product.step), 10) : null,
          product.leadTimeDays ?? null,
          product.saleStepLabel ?? null,
          brandId,
          product.priceBasis ?? "unit",
          product.showStepPrice ?? false,
        ],
      );
      const productId = created.rows[0]?.id as string;
      for (const [position, variant] of product.variants.entries()) {
        const sku = `${E2E_STOCK_SKU_PREFIX}${tag}${index}${position}${variant.sku}`.toUpperCase();
        skus.push(sku);
        const row = await db.query(
          `insert into product_variant (id, "productId", sku, price, position, "isDefault", "saleStep", "updatedAt")
           values (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, now()) returning id`,
          [
            productId,
            sku,
            variant.price ?? product.price ?? 1000,
            position,
            position === 0,
            variant.step ? Number.parseInt(e2eTicks(variant.step), 10) : null,
          ],
        );
        if (variant.physical !== null) {
          await db.query(
            `insert into inventory_item (id, "variantId", "warehouseId", physical, "physicalAsOf", "lowStockSteps", "updatedAt")
             values (gen_random_uuid()::text, $1, $2, $3::bigint, $4, $5, now())`,
            [
              row.rows[0]?.id as string,
              warehouseId,
              e2eTicks(variant.physical),
              asOf?.toISOString() ?? null,
              variant.lowStockSteps ?? null,
            ],
          );
        }
      }
    }
  });
  return skus;
}

/**
 * Pune (sau scoate) poza Oblio a depozitului implicit, `hoursAgo` ore în urmă; `null` = nicio poză. Doar pozele create de
 * test (`fileName = e2e-stoc`) se ating.
 */
export async function setE2eStockSnapshot(hoursAgo: number | null): Promise<void> {
  await withClient(async (db) => {
    await db.query(`delete from stock_snapshot where "fileName" = $1`, [E2E_STOCK_SNAPSHOT]);
    if (hoursAgo === null) return;
    const warehouse = await db.query(`select id from warehouse where "isDefault" limit 1`);
    const warehouseId = warehouse.rows[0]?.id as string | undefined;
    if (!warehouseId) throw new Error("Nu există depozitul implicit în baza de test (seed lipsă?)");
    await db.query(
      `insert into stock_snapshot (id, "warehouseId", "takenAt", source, "fileName")
       values (gen_random_uuid()::text, $1, $2, 'import', $3)`,
      [warehouseId, new Date(Date.now() - hoursAgo * 3_600_000).toISOString(), E2E_STOCK_SNAPSHOT],
    );
  });
}

/** Stocul unei variante (după SKU) și mișcările ei, citite din bază; cantitățile ca text în zecimi de miime. */
export async function readE2eStock(sku: string): Promise<{
  variantId: string;
  physical: string | null;
  /** Pragul «stoc mic» propriu (în pași); nul = setarea globală sau fără rând de stoc */
  lowStockSteps: number | null;
  /** Tamponul de siguranță, în zecimi de miime (text); nul = fără rând de stoc */
  safetyBuffer: string | null;
  movements: Array<{
    kind: string;
    reason: string | null;
    note: string | null;
    deltaPhysical: string;
    physicalAfter: string;
    effectiveAt: Date;
    actorLabel: string | null;
  }>;
} | null> {
  return withClient(async (db) => {
    const variant = await db.query(`select id from product_variant where sku = $1`, [sku]);
    const variantId = variant.rows[0]?.id as string | undefined;
    if (!variantId) return null;
    const item = await db.query(
      `select physical::text as physical, "lowStockSteps", "safetyBuffer"::text as "safetyBuffer" from inventory_item where "variantId" = $1`,
      [variantId],
    );
    const movements = await db.query(
      `select kind, reason, note, "deltaPhysical"::text as "deltaPhysical", "physicalAfter"::text as "physicalAfter",
              "effectiveAt", "actorLabel"
       from stock_movement where "variantId" = $1 order by "effectiveAt" asc, "createdAt" asc`,
      [variantId],
    );
    return {
      variantId,
      physical: (item.rows[0]?.physical as string | undefined) ?? null,
      lowStockSteps: (item.rows[0]?.lowStockSteps as number | null | undefined) ?? null,
      safetyBuffer: (item.rows[0]?.safetyBuffer as string | undefined) ?? null,
      movements: movements.rows as never,
    };
  });
}

/** Configurarea de vânzare a unui SKU (a produsului și a variantei), citită din bază, pentru verificarea importurilor. */
export async function readE2eSale(sku: string): Promise<{
  product: Record<string, unknown>;
  variant: Record<string, unknown>;
} | null> {
  return withClient(async (db) => {
    const row = await db.query(
      `select v."productId" as pid, v."measureUnitId" as v_unit, v."priceBasis" as v_basis, v."saleStep" as v_step,
              v."minSteps" as v_min, v."stockStatus" as v_status, v."smartbillMode" as v_mode,
              v."smartbillRatio" as v_ratio, v."smartbillUnitName" as v_sbname,
              p."measureUnitId" as p_unit, p."priceBasis" as p_basis, p."saleStep" as p_step, p."minSteps" as p_min,
              p."saleStepLabel" as p_label, p."leadTimeDays" as p_lead, p."manageStock" as p_manage,
              p."stockStatus" as p_status
       from product_variant v join product p on p.id = v."productId" where v.sku = $1`,
      [sku],
    );
    const r = row.rows[0] as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      product: {
        unit: r["p_unit"],
        priceBasis: r["p_basis"],
        saleStep: r["p_step"],
        minSteps: r["p_min"],
        saleStepLabel: r["p_label"],
        leadTimeDays: r["p_lead"],
        manageStock: r["p_manage"],
        stockStatus: r["p_status"],
      },
      variant: {
        unit: r["v_unit"],
        priceBasis: r["v_basis"],
        saleStep: r["v_step"],
        minSteps: r["v_min"],
        stockStatus: r["v_status"],
        smartbillMode: r["v_mode"],
        smartbillRatio: r["v_ratio"],
        smartbillUnitName: r["v_sbname"],
      },
    };
  });
}

/** Creează un rol de test (cheia începe cu `e2e-`) cu permisiunile date, existente în baza de test. */
export async function createE2eRole(key: string, permissionKeys: readonly string[]): Promise<void> {
  if (!key.startsWith("e2e-")) throw new Error("Rolurile de test au cheia care începe cu «e2e-»");
  await withClient(async (db) => {
    const role = await db.query(
      `insert into role (id, key, name, "isSystem") values (gen_random_uuid()::text, $1, $2, false)
       on conflict (key) do update set name = excluded.name returning id`,
      [key, `Rol de test ${key}`],
    );
    const roleId = role.rows[0]?.id as string;
    await db.query(`delete from role_permission where "roleId" = $1`, [roleId]);
    for (const permission of permissionKeys) {
      const found = await db.query(`select id from permission where key = $1`, [permission]);
      const permissionId = found.rows[0]?.id as string | undefined;
      if (!permissionId) throw new Error(`Permisiunea ${permission} nu există în baza de test`);
      await db.query(`insert into role_permission ("roleId", "permissionId") values ($1, $2)`, [
        roleId,
        permissionId,
      ]);
    }
  });
}

/**
 * Șterge TOT ce au creat testele de stoc: mișcările (registrul e imuabil: triggerul se oprește TEMPORAR, în aceeași
 * tranzacție, doar pentru variantele `E2ESTOC…` ale bazei de test), rândurile de stoc, produsele, unitățile, pozele și
 * rolurile `e2e-…`. Întoarce câte produse s-au șters.
 */
export async function removeE2eStock(options: { tag?: string } = {}): Promise<number> {
  const { tag } = options;
  if (tag !== undefined && !/^[0-9a-f]{3,12}$/.test(tag)) {
    throw new Error("Tag-ul curățării trebuie să fie hexazecimal (3–12 caractere), nu un tipar");
  }
  // fără tag: tot ce are prefixul testelor de stoc; cu tag: DOAR produsele acelui fișier de teste (rulate în paralel,
  // fișierele nu își șterg produsele între ele)
  const skuLike =
    tag === undefined ? `${E2E_STOCK_SKU_PREFIX}%` : `${E2E_STOCK_SKU_PREFIX}${tag.toUpperCase()}%`;
  const slugLike = tag === undefined ? "e2e-stoc-%" : `e2e-stoc-${tag}-%`;
  const unitLike = tag === undefined ? "e2e%" : `e2e${tag}%`;
  return withClient(async (db) => {
    await db.query("BEGIN");
    try {
      await db.query(
        'ALTER TABLE "stock_movement" DISABLE TRIGGER "stock_movement_no_update_delete"',
      );
      await db.query(
        `delete from stock_movement where "variantId" in (select id from product_variant where sku like $1)`,
        [skuLike],
      );
      await db.query(
        'ALTER TABLE "stock_movement" ENABLE TRIGGER "stock_movement_no_update_delete"',
      );
      await db.query(
        `delete from inventory_item where "variantId" in (select id from product_variant where sku like $1)`,
        [skuLike],
      );
      const products = await db.query(`delete from product where slug like $1`, [slugLike]);
      await db.query(`delete from brand where slug like $1`, [slugLike]);
      await db.query(
        `delete from measure_unit where code like $1 and "isSystem" = false
           and not exists (select 1 from product p where p."measureUnitId" = measure_unit.id)`,
        [unitLike],
      );
      if (tag === undefined) await removeSharedStockRows(db);
      await db.query("COMMIT");
      return products.rowCount ?? 0;
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  });
}

/** Rolurile `e2e-…` și poza de stoc de test: comune tuturor fișierelor, deci se șterg separat de produsele unui tag. */
async function removeSharedStockRows(db: {
  query: (sql: string, values?: unknown[]) => Promise<unknown>;
}): Promise<void> {
  await db.query(`delete from stock_snapshot where "fileName" = $1`, [E2E_STOCK_SNAPSHOT]);
  await removeSimulatedSnapshots(db);
  await db.query(
    `delete from user_role where "roleId" in (select id from role where key like 'e2e-%' and key not like 'e2e-depozite-%')`,
  );
  // rolurile `e2e-depozite-…` aparțin lui `e2e/warehouses.spec.ts` (care rulează în paralel și le șterge singur la final)
  await db.query(
    `delete from role where key like 'e2e-%' and key not like 'e2e-depozite-%' and "isSystem" = false`,
  );
}

/**
 * Pozele create de citirea cu stoc DEMO (`e2e/oblio-stock.spec.ts`). Mișcările lor sunt ale variantelor din catalog; triggerul
 * de imuabilitate se oprește doar cât durează ștergerea.
 */
async function removeSimulatedSnapshots(db: {
  query: (sql: string, values?: unknown[]) => Promise<unknown>;
}): Promise<void> {
  const simulated = `select id from stock_snapshot where source = 'api' and report->>'simulated' = 'true'`;
  await db.query('ALTER TABLE "stock_movement" DISABLE TRIGGER "stock_movement_no_update_delete"');
  await db.query(`delete from stock_movement where "snapshotId" in (${simulated})`);
  await db.query('ALTER TABLE "stock_movement" ENABLE TRIGGER "stock_movement_no_update_delete"');
  await db.query(`delete from stock_snapshot where id in (${simulated})`);
}

/** Cantitățile fizice ale întregului stoc, ca să poată fi puse la loc după citirea DEMO (care le rescrie pe toate). */
export async function readE2eStockLevels(): Promise<
  Array<{ id: string; physical: string; physicalAsOf: Date | null }>
> {
  return withClient(async (db) => {
    const result = await db.query(
      `select id, physical::text as physical, "physicalAsOf" from inventory_item`,
    );
    return result.rows as never;
  });
}

/** Pune la loc cantitățile, șterge pozele DEMO și starea citirii (și invalidează cache-ul setărilor). */
export async function restoreE2eOblioStock(
  levels: Awaited<ReturnType<typeof readE2eStockLevels>>,
): Promise<void> {
  await withClient(async (db) => {
    await db.query("BEGIN");
    try {
      await removeSimulatedSnapshots(db);
      for (const level of levels) {
        await db.query(
          `update inventory_item set physical = $2::bigint, "physicalAsOf" = $3 where id = $1`,
          [level.id, level.physical, level.physicalAsOf],
        );
      }
      await db.query(
        `delete from setting where key in ('stockState.oblio.lastRead', 'stockState.oblio.demo', 'inventory.oblioReadManagements')`,
      );
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  });
  // cheia `SETTINGS_CACHE_KEY`, literal ca în `setE2eFeatureFlag`
  await withRedis((redis) => redis.del("ecom:settings:v1"));
}

/** Bifele de gestionare ale unei variante (după SKU): a produsului și suprascrierea de pe variantă. */
export async function readE2eManageFlags(sku: string): Promise<{
  productId: string;
  variantId: string;
  productManage: boolean;
  variantManage: boolean | null;
} | null> {
  return withClient(async (db) => {
    const result = await db.query(
      `select p.id as "productId", v.id as "variantId", p."manageStock" as "productManage", v."manageStock" as "variantManage"
         from product_variant v join product p on p.id = v."productId" where v.sku = $1`,
      [sku],
    );
    return (result.rows[0] as never) ?? null;
  });
}

/** Șterge rolurile `e2e-…` și poza de test (comune); folosită de fișierul care le creează, după curățarea pe tag. */
export async function removeE2eStockShared(): Promise<void> {
  await withClient(async (db) => {
    // într-o tranzacție: triggerul de imuabilitate al mișcărilor nu rămâne oprit dacă ștergerea eșuează
    await db.query("BEGIN");
    try {
      await removeSharedStockRows(db);
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  });
}

/** Rândurile de audit `stock.adjust` ale unei variante (entityId = `<varianta>:<depozitul>`). */
export async function readE2eStockAudit(
  variantId: string,
  action = "stock.adjust",
): Promise<
  {
    outcome: string;
    actorLabel: string | null;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
  }[]
> {
  return withClient(async (db) => {
    const result = await db.query(
      `select outcome, "actorLabel", before, after from audit_log
       where action = $2 and "entityId" like $1 order by "createdAt" asc`,
      [`${variantId}:%`, action],
    );
    return result.rows as never;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Depozite (Faza 5, punctul 13c): testele din browser creează depozite cu numele `E2E Depozit …` și pot redenumi o dată
// depozitul implicit (numele se restabilește la final). Flag-ul `multiWarehouse` e global: îl pornește/oprește
// `e2e/warehouses.spec.ts` cu `setE2eFeatureFlag`.
// ---------------------------------------------------------------------------------------------------------------------

/** Prefixul numelor depozitelor create de teste: după el se găsesc și se șterg */
export const E2E_WAREHOUSE_PREFIX = "E2E Depozit";

/** Depozitul cu numele dat, așa cum e în bază, sau `null` */
export async function readE2eWarehouse(name: string): Promise<{
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  isDefault: boolean;
} | null> {
  return withClient(async (db) => {
    const result = await db.query(
      `select id, code, name, "isActive", "isDefault" from warehouse where name = $1`,
      [name],
    );
    return (result.rows[0] as never) ?? null;
  });
}

/** Câte depozite există (toate) */
export async function countE2eWarehouses(): Promise<number> {
  return withClient(async (db) => {
    const result = await db.query(`select count(*)::int as n from warehouse`);
    return (result.rows[0]?.n as number | undefined) ?? 0;
  });
}

/** Numele depozitului implicit */
export async function readE2eDefaultWarehouseName(): Promise<string> {
  return withClient(async (db) => {
    const result = await db.query(`select name from warehouse where "isDefault" limit 1`);
    const name = result.rows[0]?.name as string | undefined;
    if (!name) throw new Error("Nu există depozitul implicit în baza de test (seed lipsă?)");
    return name;
  });
}

/** Redenumește depozitul implicit (pentru a-l restabili după un test care îl redenumește din interfață) */
export async function setE2eDefaultWarehouseName(name: string): Promise<void> {
  await withClient(async (db) => {
    await db.query(`update warehouse set name = $1, "updatedAt" = now() where "isDefault"`, [name]);
  });
}

/**
 * Pune stoc fizic pentru o variantă (SKU `E2ESTOC…`, creată de `seedE2eStock`) într-un depozit al testelor (`E2E Depozit …`),
 * ca depozitul să aibă «stoc nenul». `physical` cu virgulă, ca la `seedE2eStock`.
 */
export async function putE2eStockInWarehouse(
  warehouseName: string,
  sku: string,
  physical: string,
): Promise<void> {
  if (!warehouseName.startsWith(E2E_WAREHOUSE_PREFIX) || !sku.startsWith(E2E_STOCK_SKU_PREFIX)) {
    throw new Error("Doar depozitele «E2E Depozit …» și variantele E2ESTOC… se ating");
  }
  await withClient(async (db) => {
    const warehouse = await db.query(`select id from warehouse where name = $1`, [warehouseName]);
    const variant = await db.query(`select id from product_variant where sku = $1`, [sku]);
    const warehouseId = warehouse.rows[0]?.id as string | undefined;
    const variantId = variant.rows[0]?.id as string | undefined;
    if (!warehouseId || !variantId) throw new Error("Depozitul sau varianta de test lipsește");
    await db.query(
      `insert into inventory_item (id, "variantId", "warehouseId", physical, "updatedAt")
       values (gen_random_uuid()::text, $1, $2, $3::bigint, now())
       on conflict ("variantId", "warehouseId") do update set physical = excluded.physical`,
      [variantId, warehouseId, e2eTicks(physical)],
    );
  });
}

/** Golește stocul unui depozit al testelor (șterge rândurile de stoc ale variantelor `E2ESTOC…` din el) */
export async function clearE2eWarehouseStock(warehouseName: string): Promise<void> {
  if (!warehouseName.startsWith(E2E_WAREHOUSE_PREFIX)) {
    throw new Error("Doar depozitele «E2E Depozit …» se ating");
  }
  await withClient(async (db) => {
    await db.query(
      `delete from inventory_item where "warehouseId" in (select id from warehouse where name = $1)
         and "variantId" in (select id from product_variant where sku like $2)`,
      [warehouseName, `${E2E_STOCK_SKU_PREFIX}%`],
    );
  });
}

/**
 * Șterge depozitele create de teste (`E2E Depozit …`, niciodată cel implicit) cu rândurile lor de stoc de test. Auditul rămâne
 * (jurnalul e doar de adăugare). Întoarce câte depozite s-au șters.
 */
export async function removeE2eWarehouses(): Promise<number> {
  return withClient(async (db) => {
    const found = await db.query(
      `select id from warehouse where name like $1 and not "isDefault"`,
      [`${E2E_WAREHOUSE_PREFIX}%`],
    );
    const ids = found.rows.map((row) => row.id as string);
    if (ids.length === 0) return 0;
    await db.query(
      `delete from inventory_item where "warehouseId" = any($1::text[])
         and "variantId" in (select id from product_variant where sku like $2)`,
      [ids, `${E2E_STOCK_SKU_PREFIX}%`],
    );
    await db.query(`delete from stock_snapshot where "fileName" = $1`, [E2E_WAREHOUSE_SNAPSHOT]);
    const removed = await db.query(`delete from warehouse where id = any($1::text[])`, [ids]);
    return removed.rowCount ?? 0;
  });
}

/** Acțiunile din jurnalul de audit pentru depozitul cu numele dat, în ordine (cele mai vechi primele) */
export async function readE2eWarehouseAudit(
  warehouseName: string,
): Promise<{ action: string; outcome: string; actorLabel: string | null }[]> {
  return withClient(async (db) => {
    const result = await db.query(
      `select a.action, a.outcome, a."actorLabel" from audit_log a
         join warehouse w on w.id = a."entityId"
       where a.entity = 'warehouse' and w.name = $1 order by a."createdAt" asc`,
      [warehouseName],
    );
    return result.rows as never;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Stoc cu mai multe depozite (Faza 5, punctul 13d): selectorul de depozit și transferul. Depozitele se creează direct în bază
// (cu steagul oprit nu există ecran pentru ele), cu numele `E2E Depozit …`; pozele lor au `fileName = e2e-depozit`.
// ---------------------------------------------------------------------------------------------------------------------

const E2E_WAREHOUSE_SNAPSHOT = "e2e-depozit";

/** Codul derivat din nume, ca în serviciu: litere mici, `_` în loc de spații (doar pentru numele `E2E Depozit …`) */
export function e2eWarehouseCode(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

/** Creează un depozit activ cu numele dat (care începe cu «E2E Depozit»); întoarce id-ul și codul */
export async function createE2eWarehouse(name: string): Promise<{ id: string; code: string }> {
  if (!name.startsWith(E2E_WAREHOUSE_PREFIX)) {
    throw new Error("Doar depozitele «E2E Depozit …» se creează din teste");
  }
  const code = e2eWarehouseCode(name);
  return withClient(async (db) => {
    const result = await db.query(
      `insert into warehouse (id, code, name, "isDefault", "isActive", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, false, true, now()) returning id`,
      [code, name],
    );
    return { id: result.rows[0]?.id as string, code };
  });
}

/** Activează / dezactivează depozitele `E2E Depozit …` cu numele date (niciodată cel implicit) */
export async function setE2eWarehousesActive(
  names: readonly string[],
  active: boolean,
): Promise<void> {
  if (names.some((name) => !name.startsWith(E2E_WAREHOUSE_PREFIX))) {
    throw new Error("Doar depozitele «E2E Depozit …» se ating");
  }
  await withClient(async (db) => {
    await db.query(
      `update warehouse set "isActive" = $2, "updatedAt" = now() where name = any($1::text[]) and not "isDefault"`,
      [names, active],
    );
  });
}

/** Dezactivează toate depozitele `E2E Depozit …` în afară de cele date (ca selectorul să știe câte depozite active sunt) */
export async function keepOnlyE2eWarehousesActive(keepNames: readonly string[]): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `update warehouse set "isActive" = (name = any($2::text[])), "updatedAt" = now()
       where name like $1 and not "isDefault"`,
      [`${E2E_WAREHOUSE_PREFIX}%`, keepNames],
    );
  });
}

/** O poză Oblio pentru un depozit al testelor (ca transferul să arate avertismentul despre poza Oblio) */
export async function putE2eWarehouseSnapshot(warehouseName: string): Promise<void> {
  if (!warehouseName.startsWith(E2E_WAREHOUSE_PREFIX)) {
    throw new Error("Doar depozitele «E2E Depozit …» se ating");
  }
  await withClient(async (db) => {
    const warehouse = await db.query(`select id from warehouse where name = $1`, [warehouseName]);
    const warehouseId = warehouse.rows[0]?.id as string | undefined;
    if (!warehouseId) throw new Error("Depozitul de test lipsește");
    await db.query(
      `insert into stock_snapshot (id, "warehouseId", "takenAt", source, "fileName")
       values (gen_random_uuid()::text, $1, $2, 'import', $3)`,
      [warehouseId, new Date(Date.now() - 3_600_000).toISOString(), E2E_WAREHOUSE_SNAPSHOT],
    );
  });
}

/**
 * Stocul unei variante într-un depozit: numele unui depozit `E2E Depozit …` sau `"default"`. Cantitățile ca text, în zecimi de
 * miime; `null` dacă nu există rând de stoc acolo.
 */
export async function readE2eStockIn(
  warehouse: string,
  sku: string,
): Promise<{ physical: string; committed: string; reserved: string } | null> {
  return withClient(async (db) => {
    const result = await db.query(
      `select i.physical::text as physical, i.committed::text as committed, i.reserved::text as reserved
         from inventory_item i
         join product_variant v on v.id = i."variantId"
         join warehouse w on w.id = i."warehouseId"
        where v.sku = $1 and ($2 = 'default' and w."isDefault" or w.name = $2)`,
      [sku, warehouse],
    );
    return (result.rows[0] as never) ?? null;
  });
}

/** Mișcările de transfer ale unei variante (după SKU), cu numele depozitului, în ordinea creării */
export async function readE2eTransfers(sku: string): Promise<
  {
    kind: string;
    warehouse: string;
    deltaPhysical: string;
    refType: string | null;
    refId: string | null;
    note: string | null;
    actorLabel: string | null;
  }[]
> {
  return withClient(async (db) => {
    const result = await db.query(
      `select m.kind, w.name as warehouse, m."deltaPhysical"::text as "deltaPhysical", m."refType", m."refId", m.note,
              m."actorLabel"
         from stock_movement m
         join product_variant v on v.id = m."variantId"
         join warehouse w on w.id = m."warehouseId"
        where v.sku = $1 and m.kind in ('transfer_out', 'transfer_in')
        order by m."createdAt" asc, m.kind desc`,
      [sku],
    );
    return result.rows as never;
  });
}

/** Rândurile de audit `stock.transfer` pentru un transfer (după `refId` al mișcărilor) */
export async function readE2eTransferAudit(refId: string): Promise<
  {
    outcome: string;
    actorLabel: string | null;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
  }[]
> {
  return withClient(async (db) => {
    const result = await db.query(
      `select outcome, "actorLabel", before, after from audit_log
        where action = 'stock.transfer' and "entityId" = $1 order by "createdAt" asc`,
      [refId],
    );
    return result.rows as never;
  });
}

/** Șterge un rol de test `e2e-…` și atribuirile lui (pentru fișierele care își țin rolul în afara curățării comune) */
export async function removeE2eRole(key: string): Promise<void> {
  if (!key.startsWith("e2e-")) throw new Error("Rolurile de test au cheia care începe cu «e2e-»");
  await withClient(async (db) => {
    await db.query(`delete from user_role where "roleId" in (select id from role where key = $1)`, [
      key,
    ]);
    await db.query(
      `delete from role_permission where "roleId" in (select id from role where key = $1)`,
      [key],
    );
    await db.query(`delete from role where key = $1 and "isSystem" = false`, [key]);
  });
}

/** Mută produsele de probă (după adresă) în coșul de gunoi, ca testele listei să aibă ce arăta în vederea «Coș de gunoi». */
export async function trashE2eProducts(slugs: readonly string[]): Promise<void> {
  await withClient(async (db) => {
    await db.query(`update product set "deletedAt" = now() where slug = any($1::text[])`, [
      [...slugs],
    ]);
  });
}

/** Leagă produsele de probă (după adresă) de brandul și categoria create de `seedE2eCatalogRefs(tag)`: rândul listei are atunci și linia «brand · categorie». */
export async function linkE2eProductsToCatalogRefs(
  slugs: readonly string[],
  tag: string,
): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `update product set "brandId" = (select id from brand where slug = $1) where slug = any($2::text[])`,
      [`e2e-brand-${tag}`, [...slugs]],
    );
    await db.query(
      `insert into product_category ("productId", "categoryId", "isPrimary")
       select p.id, (select id from category where slug = $1), false from product p where p.slug = any($2::text[])`,
      [`e2e-cat-${tag}`, [...slugs]],
    );
  });
}

/** Lungește SKU-urile produselor de probă (după adresă), ca testele listei să aibă și coloane SKU late, ca în datele reale. */
export async function lengthenE2eSkus(slugs: readonly string[]): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `update product_variant set sku = sku || '-RAFT-ACCESORIU-LUNG'
       where "productId" in (select id from product where slug = any($1::text[]))`,
      [[...slugs]],
    );
  });
}

/** Identificatorul unui produs de probă (după adresă): pentru teste care deschid direct `/admin/produse/<id>`. */
export async function readE2eProductId(slug: string): Promise<string> {
  return withClient(async (db) => {
    const found = await db.query(`select id from product where slug = $1`, [slug]);
    const id = found.rows[0]?.id as string | undefined;
    if (!id) throw new Error(`Produsul de probă ${slug} nu există`);
    return id;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Liste de catalog (Lotul 3a): categorii, branduri, atribute și unități de probă pentru ecranele de administrare
// ---------------------------------------------------------------------------------------------------------------------

/** Branduri de probă (adresa `e2e-brand-<tag>-NN`) cu numele date; se șterg cu `removeE2eCatalogRefs`. */
export async function seedE2eBrandList(tag: string, names: readonly string[]): Promise<void> {
  await withClient(async (db) => {
    let n = 0;
    for (const name of names) {
      n += 1;
      const slug = `e2e-brand-${tag}-${String(n).padStart(2, "0")}`;
      trackedBrands.add(slug);
      await db.query(
        `insert into brand (id, name, slug, "updatedAt") values (gen_random_uuid()::text, $1, $2, now())`,
        [name, slug],
      );
    }
  });
}

/**
 * Arbore de categorii de probă: rădăcinile au adresa `e2e-cat-<tag>-pN`, copiii `e2e-cat-<tag>-pN-cM` (cale `rădăcină/copil`).
 * Se urmăresc doar rădăcinile; `removeE2eCatalogRefs` șterge întâi copiii lor. Întoarce numele rădăcinilor.
 */
export async function seedE2eCategoryTree(
  tag: string,
  tree: readonly { name: string; children?: readonly string[] }[],
): Promise<string[]> {
  await withClient(async (db) => {
    let p = 0;
    for (const root of tree) {
      p += 1;
      const rootSlug = `e2e-cat-${tag}-p${p}`;
      trackedCategories.add(rootSlug);
      const inserted = await db.query(
        `insert into category (id, name, slug, path, depth, "sortOrder", "updatedAt")
         values (gen_random_uuid()::text, $1, $2, $2, 0, $3, now()) returning id`,
        [root.name, rootSlug, p],
      );
      const rootId = inserted.rows[0]?.id as string;
      let c = 0;
      for (const child of root.children ?? []) {
        c += 1;
        const childSlug = `e2e-cat-${tag}-p${p}-c${c}`;
        await db.query(
          `insert into category (id, "parentId", name, slug, path, depth, "sortOrder", "updatedAt")
           values (gen_random_uuid()::text, $1, $2, $3, $4, 1, $5, now())`,
          [rootId, child, childSlug, `${rootSlug}/${childSlug}`, c],
        );
      }
    }
  });
  return tree.map((root) => root.name);
}

/** Atribute de probă (cod `e2e<tag>…`): text, număr cu unitate (filtrabil), listă cu 3 opțiuni și da/nu. Urmărite pentru ștergere. */
export async function seedE2eAttributeList(tag: string): Promise<string[]> {
  const rows = [
    { code: `e2e${tag}material`, name: "Material", type: "text", unit: null, filterable: false },
    {
      code: `e2e${tag}putere`,
      name: "Putere termică",
      type: "number",
      unit: "kW",
      filterable: true,
    },
    { code: `e2e${tag}culoare`, name: "Culoare", type: "select", unit: null, filterable: true },
    {
      code: `e2e${tag}telecomanda`,
      name: "Cu telecomandă",
      type: "bool",
      unit: null,
      filterable: false,
    },
  ] as const;
  await withClient(async (db) => {
    let order = 800;
    for (const row of rows) {
      trackedAttributes.add(row.code);
      const inserted = await db.query(
        `insert into attribute (id, code, name, type, unit, "isFilterable", "sortOrder", "updatedAt")
         values (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, now()) returning id`,
        [row.code, row.name, row.type, row.unit, row.filterable, order++],
      );
      if (row.type === "select") {
        const attributeId = inserted.rows[0]?.id as string;
        let position = 0;
        for (const value of ["Alb", "Gri antracit", "Albastru"]) {
          await db.query(
            `insert into attribute_option (id, "attributeId", value, position) values (gen_random_uuid()::text, $1, $2, $3)`,
            [attributeId, value, position++],
          );
        }
      }
    }
  });
  return rows.map((row) => row.name);
}

/**
 * Readuce aspectul vitrinei la implicit: șterge rândul `Branding` și setările `appearance.*` și `maintenance.*` și invalidează cache-urile Redis ale
 * temei și ale setărilor (literal aici, ca `removeE2eStockImports`: fișierul nu importă din `src`). Pentru specul editorului de temă,
 * care schimbă setări comune întregii aplicații: îl rulează înainte și după, ca alte specuri să găsească vitrina neschimbată.
 */
export async function resetE2eAppearance(): Promise<void> {
  await withClient(async (db) => {
    await db.query("BEGIN");
    try {
      await db.query(`delete from branding`);
      await db.query(
        `delete from setting where key like 'appearance.%' or key like 'maintenance.%'`,
      );
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  });
  await withRedis((redis) => redis.del("ecom:settings:v1", "ecom:branding:v1"));
}

/**
 * Catalog de probă pentru filtrele vitrinei: o categorie, două mărci și un atribut numeric filtrabil, cu trei produse active
 * (marca A cu 10 și 20, marca B cu 30). Totul are adresa `e2e-…` și se șterge cu ajutoarele de curățare ale workerului.
 */
export async function seedE2eFilterCatalog(tag: string): Promise<{
  categoryPath: string;
  brandA: { slug: string; name: string };
  brandB: { slug: string; name: string };
  attributeCode: string;
  attributeName: string;
  products: { slug: string; title: string; value: number }[];
}> {
  const categoryPath = `e2e-cat-${tag}`;
  const brandA = { slug: `e2e-brand-a-${tag}`, name: `Marca Alfa ${tag}` };
  const brandB = { slug: `e2e-brand-b-${tag}`, name: `Marca Beta ${tag}` };
  const attributeCode = `e2e_debit_${tag}`;
  const attributeName = `Debit ${tag}`;
  trackedCategories.add(categoryPath);
  trackedBrands.add(brandA.slug);
  trackedBrands.add(brandB.slug);
  trackedAttributes.add(attributeCode);
  const plan = [
    { brand: brandA, value: 10, title: `Pompă Alfa ${tag} mică` },
    { brand: brandA, value: 20, title: `Pompă Alfa ${tag} medie` },
    {
      brand: brandB,
      value: 30,
      title: `Pompă Beta ${tag} mare, de filtrare pentru piscine, cu prefiltru, motor monofazat 230 V, protecție termică și racorduri incluse`,
    },
  ];
  const products: { slug: string; title: string; value: number }[] = [];
  await withClient(async (db) => {
    const category = await db.query(
      `insert into category (id, name, slug, path, depth, "sortOrder", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, $2, 0, 0, now()) returning id`,
      [`E2E Filtre ${tag}`, categoryPath],
    );
    const brandIds = new Map<string, string>();
    for (const brand of [brandA, brandB]) {
      const row = await db.query(
        `insert into brand (id, name, slug, "updatedAt") values (gen_random_uuid()::text, $1, $2, now()) returning id`,
        [brand.name, brand.slug],
      );
      brandIds.set(brand.slug, row.rows[0]?.id as string);
    }
    const attribute = await db.query(
      `insert into attribute (id, code, name, type, unit, "isFilterable", "sortOrder", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, 'number', 'mc/h', true, 0, now()) returning id`,
      [attributeCode, attributeName],
    );
    let index = 0;
    for (const item of plan) {
      const slug = `e2e-filtre-${tag}-${index++}`;
      trackedProducts.add(slug);
      const product = await db.query(
        `insert into product (id, slug, title, status, "manageStock", "stockStatus", "brandId", "publishedAt", "updatedAt")
         values (gen_random_uuid()::text, $1, $2, 'active', false, 'instock', $3, now(), now()) returning id`,
        [slug, item.title, brandIds.get(item.brand.slug)],
      );
      const productId = product.rows[0]?.id as string;
      await db.query(
        `insert into product_variant (id, "productId", sku, price, "isDefault", "updatedAt")
         values (gen_random_uuid()::text, $1, $2, $3, true, now())`,
        [productId, `E2E-F-${tag}-${index}`.toUpperCase(), 10000 + index * 1000],
      );
      await db.query(
        `insert into product_category ("productId", "categoryId", "isPrimary") values ($1, $2, true)`,
        [productId, category.rows[0]?.id as string],
      );
      await db.query(
        `insert into attribute_value (id, "productId", "attributeId", "numberValue")
         values (gen_random_uuid()::text, $1, $2, $3)`,
        [productId, attribute.rows[0]?.id as string, item.value],
      );
      products.push({ slug, title: item.title, value: item.value });
    }
  });
  return { categoryPath, brandA, brandB, attributeCode, attributeName, products };
}

/**
 * Un atribut de tip «listă» (select), filtrabil, cu două opțiuni, peste produsele create de `seedE2eFilterCatalog`: primele două
 * produse au opțiunea «Alb», al treilea «Albastru». Se șterge cu `removeE2eAttributes`.
 */
export async function seedE2eOptionFilter(
  tag: string,
  productSlugs: readonly string[],
): Promise<{ attributeCode: string; whiteId: string; blueId: string }> {
  const attributeCode = `e2e_culoare_${tag}`;
  trackedAttributes.add(attributeCode);
  return withClient(async (db) => {
    const attribute = await db.query(
      `insert into attribute (id, code, name, type, unit, "isFilterable", "sortOrder", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, 'select', null, true, 1, now()) returning id`,
      [attributeCode, `Culoare ${tag}`],
    );
    const attributeId = attribute.rows[0]?.id as string;
    const option = async (value: string, position: number): Promise<string> => {
      const row = await db.query(
        `insert into attribute_option (id, "attributeId", value, position) values (gen_random_uuid()::text, $1, $2, $3) returning id`,
        [attributeId, value, position],
      );
      return row.rows[0]?.id as string;
    };
    const whiteId = await option("Alb", 0);
    const blueId = await option("Albastru", 1);
    let index = 0;
    for (const slug of productSlugs) {
      const product = await db.query(`select id from product where slug = $1`, [slug]);
      const productId = product.rows[0]?.id as string | undefined;
      if (!productId) throw new Error(`Produsul de test ${slug} nu există`);
      await db.query(
        `insert into attribute_value (id, "productId", "attributeId", "optionId") values (gen_random_uuid()::text, $1, $2, $3)`,
        [productId, attributeId, index++ < 2 ? whiteId : blueId],
      );
    }
    return { attributeCode, whiteId, blueId };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Coșul (Faza 8): produse de probă cu pas, preț și stare de stoc la alegere; relații cross-sell; curățarea coșurilor.
// ---------------------------------------------------------------------------------------------------------------------

export interface E2eCartProduct {
  productId: string;
  variantId: string;
  slug: string;
  title: string;
  sku: string;
}

export interface E2eCartProductSpec {
  /** Prețul brut pe bază, în bani. */
  price: number;
  salePrice?: number;
  /** Codul unei unități create cu `seedE2eUnit` (pas fracționar); gol = bucăți. */
  unitCode?: string;
  /** Pasul de vânzare în zecimi de miime (20300 = 2,03). */
  saleStep?: number;
  saleStepLabel?: string;
  minSteps?: number;
  priceBasis?: "unit" | "step";
  stockStatus?: "instock" | "outofstock" | "onbackorder";
  leadTimeDays?: number;
  status?: "active" | "draft" | "archived";
  /** Faza 9: clasa de transport și datele de livrare ale variantei (grame, mm). */
  shippingClass?: "standard" | "oversized" | "pallet";
  weightGrams?: number;
  dimensionsMm?: [number, number, number];
}

const trackedCartVariants = new Set<string>();

/** Un produs ACTIV, cu stoc negestionat, o variantă și (opțional) unitate cu pas. Se șterge cu `removeE2eProducts`. */
export async function seedE2eCartProduct(
  tag: string,
  key: string,
  spec: E2eCartProductSpec,
): Promise<E2eCartProduct> {
  const slug = `e2e-cos-${tag}-${key}`;
  const title = `Produs coș ${key} ${tag}`;
  const sku = `E2E-COS-${tag}-${key}`.toUpperCase();
  trackedProducts.add(slug);
  return withClient(async (db) => {
    const unit = spec.unitCode
      ? ((await db.query(`select id from measure_unit where code = $1`, [spec.unitCode])).rows[0]
          ?.id as string | undefined)
      : undefined;
    const product = await db.query(
      `insert into product (id, slug, title, status, "manageStock", "stockStatus", "publishedAt", "updatedAt",
                            "priceBasis", "saleStep", "saleStepLabel", "minSteps", "measureUnitId", "leadTimeDays",
                            "shippingClass")
       values (gen_random_uuid()::text, $1, $2, $3, false, $4, now(), now(), $5, $6, $7, $8, $9, $10, $11) returning id`,
      [
        slug,
        title,
        spec.status ?? "active",
        spec.stockStatus ?? "instock",
        spec.priceBasis ?? "unit",
        spec.saleStep ?? null,
        spec.saleStepLabel ?? null,
        spec.minSteps ?? null,
        unit ?? null,
        spec.leadTimeDays ?? null,
        spec.shippingClass ?? "standard",
      ],
    );
    const productId = product.rows[0]?.id as string;
    const variant = await db.query(
      `insert into product_variant (id, "productId", sku, price, "salePrice", "saleStartsAt", "saleEndsAt", "isDefault", "updatedAt",
                                     "weightGrams", "lengthMm", "widthMm", "heightMm")
       values (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, true, now(), $7, $8, $9, $10) returning id`,
      [
        productId,
        sku,
        spec.price,
        spec.salePrice ?? null,
        spec.salePrice ? new Date(Date.now() - 86_400_000) : null,
        spec.salePrice ? new Date(Date.now() + 86_400_000) : null,
        spec.weightGrams ?? 1000,
        spec.dimensionsMm?.[0] ?? 200,
        spec.dimensionsMm?.[1] ?? 200,
        spec.dimensionsMm?.[2] ?? 200,
      ],
    );
    const variantId = variant.rows[0]?.id as string;
    trackedCartVariants.add(variantId);
    return { productId, variantId, slug, title, sku };
  });
}

/** Schimbă ce se poate schimba în admin după ce clientul are produsul în coș (preț, stoc, stare, pas). */
export async function changeE2eCartProduct(
  product: E2eCartProduct,
  change: {
    price?: number;
    stockStatus?: "instock" | "outofstock" | "onbackorder";
    status?: "active" | "draft" | "archived";
    saleStep?: number;
  },
): Promise<void> {
  await withClient(async (db) => {
    if (change.price !== undefined) {
      await db.query(`update product_variant set price = $2, "updatedAt" = now() where id = $1`, [
        product.variantId,
        change.price,
      ]);
    }
    if (change.stockStatus !== undefined) {
      await db.query(`update product set "stockStatus" = $2, "updatedAt" = now() where id = $1`, [
        product.productId,
        change.stockStatus,
      ]);
    }
    if (change.status !== undefined) {
      await db.query(`update product set status = $2, "updatedAt" = now() where id = $1`, [
        product.productId,
        change.status,
      ]);
    }
    if (change.saleStep !== undefined) {
      await db.query(`update product set "saleStep" = $2, "updatedAt" = now() where id = $1`, [
        product.productId,
        change.saleStep,
      ]);
    }
  });
}

/**
 * Așază un produs de probă în catalogul vitrinei: ordinea recomandată (`sortOrder` negativ = primul pe pagina de start și în
 * magazin), categoria și marca de probă (create înainte, cu `seedE2eCatalogRefs(tag)`).
 */
export async function placeE2eProductInCatalog(
  productId: string,
  place: { sortOrder: number; tag: string },
): Promise<void> {
  assertE2eTag(place.tag);
  await withClient(async (db) => {
    await db.query(
      `update product set "sortOrder" = $2, "brandId" = (select id from brand where slug = $3) where id = $1`,
      [productId, place.sortOrder, `e2e-brand-${place.tag}`],
    );
    await db.query(
      `insert into product_category ("productId", "categoryId", "isPrimary")
       select $1, id, true from category where slug = $2`,
      [productId, `e2e-cat-${place.tag}`],
    );
  });
}

/** Dă unui produs de probă o clasă energetică (cardul și pagina arată eticheta). */
export async function setE2eEnergyClass(productId: string, energyClass: string): Promise<void> {
  await withClient(async (db) => {
    await db.query(`update product set "energyClass" = $2, "updatedAt" = now() where id = $1`, [
      productId,
      energyClass,
    ]);
  });
}

/** Leagă două produse de probă printr-o relație (de exemplu `crosssell` sau `spare_part`). */
export async function linkE2eProducts(
  mainProductId: string,
  relatedProductId: string,
  type: "crosssell" | "spare_part" | "accessory",
): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `insert into product_relation (id, "productId", "relatedProductId", type, position)
       values (gen_random_uuid()::text, $1, $2, $3, 0)`,
      [mainProductId, relatedProductId, type],
    );
  });
}

/** Șterge coșurile care conțin variantele de probă ale acestui worker (înainte de ștergerea produselor). */
export async function removeE2eCarts(): Promise<number> {
  const ids = [...trackedCartVariants];
  trackedCartVariants.clear();
  if (ids.length === 0) return 0;
  return withClient(async (db) => {
    const result = await db.query(
      `delete from cart where id in (select "cartId" from cart_item where "variantId" = any($1::text[]))`,
      [ids],
    );
    return result.rowCount ?? 0;
  });
}

/** Valoarea unei setări (JSON) scrisă direct; cache-ul setărilor se golește. Doar baza de test. */
export async function setE2eSetting(key: string, value: unknown): Promise<void> {
  const group = key.split(".")[0] as string;
  await withClient(async (db) => {
    await db.query(
      `insert into setting (key, "group", value, "updatedAt") values ($1, $2, $3::jsonb, now())
       on conflict (key) do update set value = excluded.value, "updatedAt" = now()`,
      [key, group, JSON.stringify(value)],
    );
  });
  await withRedis((redis) => redis.del("ecom:settings:v1"));
}

export async function clearE2eSetting(key: string): Promise<void> {
  await withClient(async (db) => {
    await db.query(`delete from setting where key = $1`, [key]);
  });
  await withRedis((redis) => redis.del("ecom:settings:v1"));
}

/** Câte linii are coșul unui client de test (după email), direct din baza de test. */
export async function countE2eCartLines(email: string): Promise<number> {
  return withClient(async (db) => {
    const result = await db.query(
      `select count(*)::int as n from cart_item ci join cart c on c.id = ci."cartId" join "user" u on u.id = c."userId" where u.email = $1`,
      [email],
    );
    return (result.rows[0]?.n as number | undefined) ?? 0;
  });
}

/** Identificatorul coșului care conține varianta de probă (un singur coș, sau `null`). */
export async function e2eCartIdOfVariant(variantId: string): Promise<string | null> {
  return withClient(async (db) => {
    const result = await db.query(
      `select "cartId" from cart_item where "variantId" = $1 order by "createdAt" limit 1`,
      [variantId],
    );
    return (result.rows[0]?.cartId as string | undefined) ?? null;
  });
}

/** Identificatorul coșului contului cu acest email (sau `null`). */
export async function e2eCartIdOfUser(email: string): Promise<string | null> {
  return withClient(async (db) => {
    const result = await db.query(
      `select c.id from cart c join "user" u on u.id = c."userId" where u.email = $1 limit 1`,
      [email],
    );
    return (result.rows[0]?.id as string | undefined) ?? null;
  });
}

/**
 * Ține deschisă, pe o conexiune proprie, o tranzacție cu `FOR KEY SHARE` pe rândul coșului: nu se ciocnește cu
 * scrierile obișnuite (`UPDATE` fără chei), dar blochează orice `SELECT … FOR UPDATE` pe același rând. Dovedește că
 * serverul chiar ia blocarea coșului: o cerere care o ia așteaptă până la `release()`; una care n-o ia trece imediat.
 */
export async function holdE2eCartRowShare(
  cartId: string,
): Promise<{ release: () => Promise<void> }> {
  const client = new Client({ connectionString: dbUrl() });
  await client.connect();
  try {
    await client.query("begin");
    const row = await client.query(`select id from cart where id = $1 for key share`, [cartId]);
    if (row.rowCount !== 1) throw new Error(`Coșul ${cartId} nu există`);
  } catch (error) {
    await client.end();
    throw error;
  }
  return {
    release: async () => {
      try {
        await client.query("commit");
      } finally {
        await client.end();
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------- Faza 9

/** Domeniul emailurilor comenzilor create de E2E (se șterg după ele). */
export const E2E_ORDER_EMAIL_DOMAIN = "@e2e-comanda.invalid";

/** Setează mai multe setări deodată în baza de TEST (ca `setTestSetting`, dar fără URL explicit). */
export async function setE2eSettings(entries: Record<string, unknown>): Promise<void> {
  await withClient(async (db) => {
    for (const [key, value] of Object.entries(entries)) {
      await db.query(
        `insert into setting (key, "group", value, "updatedAt") values ($1, $2, $3::jsonb, now())
         on conflict (key) do update set value = excluded.value, "updatedAt" = now()`,
        [key, key.split(".")[0], JSON.stringify(value)],
      );
    }
  });
  // cache-ul setărilor (300 s) se golește: altfel un spec care a citit setările mai devreme (în paralel) le vede pe cele vechi
  await withRedis((redis) => redis.del("ecom:settings:v1"));
}

/** Valoarea curentă a unei setări din baza de TEST (`undefined` dacă nu e stocată). */
export async function readE2eSetting(key: string): Promise<unknown> {
  return withClient(async (db) => {
    const row = await db.query(`select value from setting where key = $1`, [key]);
    return row.rows[0]?.value;
  });
}

/** Șterge setările date (revine la valoarea implicită din registru). */
export async function clearE2eSettings(keys: readonly string[]): Promise<void> {
  await withClient(async (db) => {
    await db.query(`delete from setting where key = any($1::text[])`, [keys]);
  });
  await withRedis((redis) => redis.del("ecom:settings:v1"));
}

/**
 * Datele FICTIVE ale magazinului pentru checkout (cele reale le dă proprietarul înainte de lansare): date bancare, ridicare
 * personală activă, prefix de număr de comandă. Nu schimbă nimic în afara bazei de TEST.
 */
export async function seedE2eCheckoutSettings(): Promise<void> {
  await setE2eSettings({
    "company.legalName": "Magazin Demo SRL",
    "company.bankName": "Banca Demo",
    "company.iban": "RO00DEMO0000000000000000",
    "shipping.pickupEnabled": true,
    "checkout.orderNumberPrefix": "E2E-",
    "checkout.orderNumberDigits": 6,
  });
}

/**
 * Tag-ul unui fișier de teste E2E (`randomBytes(3).toString("hex")`), obligatoriu la curățarea pe fișier: hexazecimal, 3–12
 * caractere, ca în `removeE2eStock`. Validarea rulează ÎNAINTE de orice interogare și exclude `%`, `_` și orice alt tipar de `like`.
 */
function assertE2eTag(tag: unknown): asserts tag is string {
  if (typeof tag !== "string" || !/^[0-9a-f]{3,12}$/.test(tag)) {
    throw new Error("Tag-ul curățării trebuie să fie hexazecimal (3–12 caractere), nu un tipar");
  }
}

/**
 * Emailurile comenzilor unui fișier au forma `<prefix>-<tag>@e2e-comanda.invalid`: partea locală se termină cu `-<tag>`. Tag-ul nu
 * conține «-», deci un alt tag nu poate potrivi (nici ca sufix, nici ca prefix, nici ca parte a prefixului altui email).
 */
function orderEmailLike(tag: string): string {
  assertE2eTag(tag);
  return `%-${tag}${E2E_ORDER_EMAIL_DOMAIN}`;
}

/**
 * Notificările «O plată necesită atenție» ale plăților din comenzile unui spec (o sumă încasată diferită de total). Nu cad odată
 * cu comanda, deci altfel se adună în baza de test. Se apelează ÎNAINTE de `removeE2eOrders({ tag })`, cât plățile mai există.
 */
export async function removeE2ePaymentNotifications(options: { tag: string }): Promise<number> {
  const pattern = orderEmailLike(options?.tag);
  return withClient(async (db) => {
    const removed = await db.query(
      `delete from admin_notification n where exists (
         select 1 from payment p join customer_order o on o.id = p."orderId"
          where o.email like $1 and n."dedupKey" like concat('payment-attention:', p.id, ':%'))`,
      [pattern],
    );
    return removed.rowCount ?? 0;
  });
}

/**
 * Conturile de client pe care un spec le creează cu emailul pe eticheta lui (`…-<tag>@e2e-comanda.invalid`), ca o comandă cu acel
 * contact să fie a contului ȘI să intre în curățarea pe tag. Curățarea generală de conturi șterge doar `@example.test`, deci
 * specul le șterge el, DUPĂ `removeE2eOrders({ tag })`; altfel punctele lor rămân în baza de test și strică testele de integrare
 * ale rulării următoare. Contul de puncte ia în cascadă registrul și loturile (rândurile registrului nu se șterg direct).
 */
export async function removeE2eTaggedAccounts(options: { tag: string }): Promise<number> {
  const pattern = orderEmailLike(options?.tag);
  return withClient(async (db) => {
    await db.query(
      `delete from loyalty_account where "customerId" in (select id from "user" where email like $1)`,
      [pattern],
    );
    await deleteE2eReviewsOf(db, `select id from "user" where email like $1`, [pattern]);
    const removed = await db.query(`delete from "user" where email like $1`, [pattern]);
    return removed.rowCount ?? 0;
  });
}

/**
 * Comenzile create de un fișier de teste E2E (emailul se termină cu `-<tag>@e2e-comanda.invalid`) și tot ce atârnă de ele (linii,
 * adrese, plăți, rezervări, oferte). Fișierele rulează în paralel: un fișier șterge DOAR ce e al lui, nu comanda în lucru a altuia.
 * Rambursările și evenimentele plăților lor se șterg înainte, cu `removeE2eDemoPayments({ tag })`.
 */
export async function removeE2eOrders(options: { tag: string }): Promise<number> {
  return deleteE2eOrders(orderEmailLike(options?.tag));
}

/**
 * Curățarea GLOBALĂ: comenzile E2E ale TUTUROR tag-urilor. Doar pentru `e2e/global-setup.ts` (rânduri rămase dintr-o rulare
 * întreruptă) și `e2e/global-teardown.ts`, unde nu rulează teste; niciun spec nu o apelează (garda `e2e-orders-cleanup`).
 */
export async function removeAllE2eOrders(): Promise<number> {
  return deleteE2eOrders(`%${E2E_ORDER_EMAIL_DOMAIN}`);
}

async function deleteE2eOrders(pattern: string): Promise<number> {
  return withClient(async (db) => {
    // ofertele de plată referă comanda rezultată (RESTRICT): se șterg întâi, odată cu notificările lor (liniile și jurnalul pleacă în cascadă)
    await db.query(
      `delete from admin_notification n where exists (select 1 from order_offer o where o.email like $1 and n."dedupKey" like concat('offer_%:', o.id, '%'))`,
      [pattern],
    );
    await db.query(`delete from order_offer where email like $1`, [pattern]);
    await db.query(
      `delete from stock_commitment where "orderId" in (select id from customer_order where email like $1)`,
      [pattern],
    );
    await db.query(
      `delete from stock_reservation where "orderId" in (select id from customer_order where email like $1)`,
      [pattern],
    );
    // expedierile (Faza 12) refera comanda cu RESTRICT, iar returul refera expedierea: întâi retururile, apoi restul
    await db.query(
      `delete from shipment where kind = 'return' and "orderId" in (select id from customer_order where email like $1)`,
      [pattern],
    );
    await db.query(
      `delete from shipment where "orderId" in (select id from customer_order where email like $1)`,
      [pattern],
    );
    // documentele fiscale (Faza 13) refera comanda cu RESTRICT, iar stornoul refera factura: întâi notificările și stornourile.
    // Documentele din E2E sunt SIMULATE (DEMO), deci triggerul permite ștergerea lor; un document real nu se șterge niciodată.
    await db.query(
      `delete from admin_notification n where n."dedupKey" like 'invoice-failed:%' and substring(n."dedupKey" from 16) in (select i.id from invoice i where i."orderId" in (select id from customer_order where email like $1))`,
      [pattern],
    );
    await db.query(
      `delete from invoice where kind = 'storno' and "orderId" in (select id from customer_order where email like $1)`,
      [pattern],
    );
    await db.query(
      `delete from invoice where "orderId" in (select id from customer_order where email like $1)`,
      [pattern],
    );
    // retururile (Faza 14) refera comanda și clientul cu RESTRICT: se șterg ÎNAINTE de comandă, odată cu notificările lor (liniile și
    // jurnalul pleacă în cascadă; jurnalul nu se poate șterge direct, dar cascada din retur e permisă). Wishlist-ul și adresele
    // salvate ale conturilor de test pleacă odată cu contul (cascadă din `user`, vezi `cleanupE2eUsers`).
    await db.query(
      `delete from admin_notification n where (n."dedupKey" like 'return-requested:%' or n."dedupKey" like 'return-storno-failed:%') and exists (select 1 from return_request r where r."orderId" in (select id from customer_order where email like $1) and n."dedupKey" like concat('%:', r.id))`,
      [pattern],
    );
    await db.query(
      `delete from return_request where "orderId" in (select id from customer_order where email like $1)`,
      [pattern],
    );
    // rambursările pornite pentru retururi (Faza 14) refera comanda cu RESTRICT: se șterg după retururile care le referă
    await db.query(
      `delete from refund where "orderId" in (select id from customer_order where email like $1)`,
      [pattern],
    );
    // cererile de recenzie (Faza 17b) refera comanda cu RESTRICT: se șterg înaintea ei
    await db.query(
      `delete from review_request where "orderId" in (select id from customer_order where email like $1)`,
      [pattern],
    );
    const removed = await db.query(`delete from customer_order where email like $1`, [pattern]);
    return removed.rowCount ?? 0;
  });
}

export interface E2eOrderSnapshot {
  id: string;
  number: string;
  status: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  paymentMethod: string;
  shippingMethodCode: string;
  subtotalMinor: number;
  shippingMinor: number;
  codFeeMinor: number;
  taxMinor: number;
  totalMinor: number;
  customerId: string | null;
  installationRequested: boolean;
  installationNote: string | null;
  customerNote: string | null;
  termsConsentText: string;
  termsConsentVersion: string;
  /** Faza 14c: bifa de renunțare la dreptul de retragere (doar la comenzile cu linii digitale). */
  digitalConsentAt: Date | null;
  digitalConsentText: string | null;
  digitalConsentVersion: string | null;
  reservationExpiresAt: Date | null;
  lines: Array<{
    sku: string;
    stockState: string;
    leadTimeDays: number | null;
    lineTotalMinor: number;
    taxMinor: number;
    isDigital: boolean;
  }>;
  addresses: Array<{
    kind: string;
    countyName: string;
    localityName: string;
    vatId: string | null;
    vatIdVerification: string | null;
    postalCode: string;
  }>;
  events: string[];
  payments: Array<{ provider: string; status: string; amountMinor: number }>;
  stockCommitments: number;
  stockReservations: number;
}

/** O comandă după număr, cu liniile, adresele, plățile, evenimentele și numărul de angajări/rezervări de stoc. */
export async function readE2eOrder(number: string): Promise<E2eOrderSnapshot | null> {
  return withClient(async (db) => {
    const found = await db.query(
      `select id, number, status, "paymentStatus", "fulfillmentStatus", "paymentMethod", "shippingMethodCode", "subtotalMinor",
              "shippingMinor", "codFeeMinor", "taxMinor", "totalMinor", "customerId", "installationRequested", "installationNote",
              "customerNote", "termsConsentText", "termsConsentVersion", "reservationExpiresAt",
              "digitalConsentAt", "digitalConsentText", "digitalConsentVersion"
         from customer_order where number = $1`,
      [number],
    );
    const order = found.rows[0];
    if (!order) return null;
    const [lines, addresses, events, payments, commitments, reservations] = await Promise.all([
      db.query(
        `select sku, "stockState", "leadTimeDays", "lineTotalMinor", "taxMinor", "isDigital" from order_line where "orderId" = $1 order by "createdAt", sku`,
        [order.id],
      ),
      db.query(
        `select kind, "countyName", "localityName", "vatId", "vatIdVerification", "postalCode" from address where "orderId" = $1`,
        [order.id],
      ),
      db.query(`select type from order_event where "orderId" = $1 order by "createdAt", id`, [
        order.id,
      ]),
      db.query(`select provider, status, "amountMinor" from payment where "orderId" = $1`, [
        order.id,
      ]),
      db.query(`select count(*)::int as n from stock_commitment where "orderId" = $1`, [order.id]),
      db.query(`select count(*)::int as n from stock_reservation where "orderId" = $1`, [order.id]),
    ]);
    return {
      ...order,
      lines: lines.rows,
      addresses: addresses.rows,
      events: events.rows.map((row) => row.type as string),
      payments: payments.rows,
      stockCommitments: commitments.rows[0]?.n ?? 0,
      stockReservations: reservations.rows[0]?.n ?? 0,
    } as E2eOrderSnapshot;
  });
}

/**
 * Schimbă starea «email verificat» a unui cont de test (`promoteE2eUser` îl marchează mereu verificat; produsele digitale se comandă
 * doar cu un cont verificat, deci testul «email neverificat» îl scoate după autentificare).
 */
export async function setE2eUserVerified(email: string, verified: boolean): Promise<void> {
  await withClient(async (db) => {
    await db.query(`update "user" set "emailVerified" = $2 where email = $1`, [email, verified]);
  });
}

/** Scrie direct cantitatea unei linii din coșul unui cont (un coș vechi, de dinainte de regula «maxim o bucată» pe produs digital). */
export async function setE2eCartQuantity(
  email: string,
  variantId: string,
  quantityTicks: bigint,
): Promise<number> {
  return withClient(async (db) => {
    const result = await db.query(
      `update cart_item set quantity = $3
         where "variantId" = $2
           and "cartId" in (select c.id from cart c join "user" u on u.id = c."userId" where u.email = $1)`,
      [email, variantId, quantityTicks.toString()],
    );
    return result.rowCount ?? 0;
  });
}

/** Câte comenzi cu emailul dat există (pentru «o singură comandă la dublu-click»). */
export async function countE2eOrdersByEmail(email: string): Promise<number> {
  return withClient(async (db) => {
    const row = await db.query(`select count(*)::int as n from customer_order where email = $1`, [
      email,
    ]);
    return row.rows[0]?.n ?? 0;
  });
}

/** Șterge zonele de livrare ale testelor (numele începe cu «E2E »); metodele dispar în cascadă. Doar baza de test. */
export async function removeE2eShippingZones(): Promise<number> {
  return withClient(async (db) => {
    const result = await db.query(`delete from shipping_zone where name like 'E2E %'`);
    return result.rowCount ?? 0;
  });
}

/** O zonă de livrare a testelor, cu județele, tariful și starea (pentru verificarea a ce a scris ecranul). */
export async function readE2eShippingZone(name: string): Promise<{
  isActive: boolean;
  countyCodes: number[];
  method: { priceMinor: number; codFeeMinor: number; freeAboveMinor: number | null } | null;
} | null> {
  return withClient(async (db) => {
    const zone = await db.query(
      `select id, "isActive", "countyCodes" from shipping_zone where name = $1`,
      [name],
    );
    const row = zone.rows[0] as
      { id: string; isActive: boolean; countyCodes: number[] } | undefined;
    if (!row) return null;
    const method = await db.query(
      `select "priceMinor", "codFeeMinor", "freeAboveMinor" from shipping_method where "zoneId" = $1 limit 1`,
      [row.id],
    );
    const m = method.rows[0] as
      { priceMinor: number; codFeeMinor: number; freeAboveMinor: number | null } | undefined;
    return {
      isActive: row.isActive,
      countyCodes: [...row.countyCodes].sort((a, b) => a - b),
      method: m ?? null,
    };
  });
}

// ------------------------------------------------------------------------------------------- plăți cu card (Faza 10)

/** Activează furnizorul DEMO și îl alege pentru butonul «Card online» (doar în baza de test; DEMO cere E2E_HARNESS=1 pe server). */
export async function seedE2eDemoPayments(
  refund: "confirmed" | "pending" | "failed" | "manual_required" = "confirmed",
): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `insert into integration (id, type, provider, config, "isActive", "updatedAt")
       values (gen_random_uuid()::text, 'payment', 'demo', $1::jsonb, true, now())
       on conflict (type, provider) do update set config = excluded.config, "isActive" = true, "updatedAt" = now()`,
      [JSON.stringify({ mode: "test", demoRefund: refund })],
    );
  });
  await setE2eSettings({ "payment.cardProvider": "demo" });
}

/**
 * Partea PE TAG a plăților DEMO: rambursările comenzilor fișierului și evenimentele webhook legate de plățile lor (rambursările
 * blochează ștergerea comenzii, deci se apelează ÎNAINTE de `removeE2eOrders({ tag })`). Nu atinge starea comună: rândul
 * `integration`, setarea `payment.cardProvider` și evenimentele care nu se leagă de o comandă sunt ale lui `removeAllE2eDemoPayments`.
 */
export async function removeE2eDemoPayments(options: { tag: string }): Promise<void> {
  const pattern = orderEmailLike(options?.tag);
  await withClient(async (db) => {
    await db.query(
      `delete from refund where "orderId" in (select id from customer_order where email like $1)`,
      [pattern],
    );
    await db.query(
      `delete from payment_webhook_event where "paymentId" in (
         select p.id from payment p join customer_order o on o.id = p."orderId" where o.email like $1)`,
      [pattern],
    );
  });
}

/**
 * Starea comună a furnizorului DEMO, DOAR starea (nu comenzi, nu rambursări): rândul `integration` de tip plată și alegerea
 * `payment.cardProvider`. Un singur rând și o singură setare pentru toată baza, deci nu se pot filtra pe tag. Orice spec care
 * apelează `seedE2eDemoPayments` o apelează în `afterAll` (garda `e2e-orders-cleanup`), ca «Card online» să nu rămână activ pentru
 * specurile care rulează după el (`checkout.spec.ts` afirmă că cardul NU există).
 */
export async function removeE2eDemoProvider(): Promise<void> {
  await withClient(async (db) => {
    await db.query(`delete from integration where type = 'payment'`);
  });
  await clearE2eSettings(["payment.cardProvider"]);
}

/**
 * Partea GLOBALĂ a plăților DEMO: rambursările și evenimentele tuturor comenzilor E2E, evenimentele DEMO sau respinse care nu se leagă de
 * o comandă, integrarea de plată și alegerea furnizorului (un singur rând pentru toată baza). Doar pentru `global-setup` și
 * `global-teardown`; niciun spec nu o apelează (garda `e2e-orders-cleanup`). Se apelează ÎNAINTE de `removeAllE2eOrders`.
 */
export async function removeAllE2eDemoPayments(): Promise<void> {
  await withClient(async (db) => {
    const pattern = `%${E2E_ORDER_EMAIL_DOMAIN}`;
    await db.query(
      `delete from refund where "orderId" in (select id from customer_order where email like $1)`,
      [pattern],
    );
    await db.query(
      `delete from payment_webhook_event where provider = 'demo' or status = 'rejected' or "paymentId" in (
         select p.id from payment p join customer_order o on o.id = p."orderId" where o.email like $1)`,
      [pattern],
    );
  });
  await removeE2eDemoProvider();
}

/** Stare reală a plăților unei comenzi: tentative, rambursări, evenimente webhook înregistrate pentru ele. */
export interface E2ePaymentsSnapshot {
  orderStatus: string;
  orderPaymentStatus: string;
  payments: Array<{
    attemptNo: number;
    provider: string;
    status: string;
    amountMinor: number;
    capturedAmountMinor: number | null;
    refundCommittedMinor: number;
    attentionReason: string | null;
    cardLast4: string | null;
  }>;
  refunds: Array<{ amountMinor: number; status: string; kind: string; reason: string }>;
  events: string[];
  processedWebhookEvents: number;
  commitments: number;
  activeReservations: number;
}

export async function readE2ePayments(number: string): Promise<E2ePaymentsSnapshot | null> {
  return withClient(async (db) => {
    const order = (
      await db.query(`select id, status, "paymentStatus" from customer_order where number = $1`, [
        number,
      ])
    ).rows[0];
    if (!order) return null;
    const [payments, refunds, events, processed, commitments, reservations] = await Promise.all([
      db.query(
        `select "attemptNo", provider, status, "amountMinor", "capturedAmountMinor", "refundCommittedMinor",
                "attentionReason", "cardLast4"
           from payment where "orderId" = $1 order by "attemptNo"`,
        [order.id],
      ),
      db.query(
        `select "amountMinor", status, kind, reason from refund where "orderId" = $1 order by "createdAt"`,
        [order.id],
      ),
      db.query(`select type from order_event where "orderId" = $1 order by "createdAt", id`, [
        order.id,
      ]),
      db.query(
        `select count(*)::int as n from payment_webhook_event
          where status = 'processed' and "paymentId" in (select id from payment where "orderId" = $1)`,
        [order.id],
      ),
      db.query(`select count(*)::int as n from stock_commitment where "orderId" = $1`, [order.id]),
      db.query(
        `select count(*)::int as n from stock_reservation where "orderId" = $1 and status = 'active'`,
        [order.id],
      ),
    ]);
    return {
      orderStatus: order.status as string,
      orderPaymentStatus: order.paymentStatus as string,
      payments: payments.rows as E2ePaymentsSnapshot["payments"],
      refunds: refunds.rows as E2ePaymentsSnapshot["refunds"],
      events: events.rows.map((row) => row.type as string),
      processedWebhookEvents: processed.rows[0]?.n ?? 0,
      commitments: commitments.rows[0]?.n ?? 0,
      activeReservations: reservations.rows[0]?.n ?? 0,
    };
  });
}

/** Id-ul ultimei plăți a comenzii (pentru adresele de admin). */
export async function readE2eLastPaymentId(number: string): Promise<string | null> {
  return withClient(async (db) => {
    const found = await db.query(
      `select p.id from payment p join customer_order o on o.id = p."orderId"
        where o.number = $1 order by p."attemptNo" desc limit 1`,
      [number],
    );
    return (found.rows[0]?.id as string | undefined) ?? null;
  });
}

/** Pune stoc fizic gestionat pentru o variantă din coș (produsul devine cu stoc gestionat), în depozitul implicit. */
export async function setE2eCartStock(variantId: string, physical: string): Promise<void> {
  await withClient(async (db) => {
    const warehouse = (await db.query(`select id from warehouse where "isDefault" limit 1`)).rows[0]
      ?.id as string | undefined;
    if (!warehouse) throw new Error("Nu există depozitul implicit în baza de test (seed lipsă?)");
    await db.query(
      `update product set "manageStock" = true where id = (select "productId" from product_variant where id = $1)`,
      [variantId],
    );
    await db.query(
      `insert into inventory_item (id, "variantId", "warehouseId", physical, "updatedAt")
       values (gen_random_uuid()::text, $1, $2, $3::bigint, now())
       on conflict ("variantId", "warehouseId") do update set physical = excluded.physical`,
      [variantId, warehouse, e2eTicks(physical)],
    );
  });
}

/** Trece timpul pentru rezervările comenzii: expiră ca la jobul de stoc (rezervarea se eliberează, contorul scade). */
export async function expireE2eOrderReservations(number: string): Promise<number> {
  return withClient(async (db) => {
    await db.query("BEGIN");
    try {
      const rows = await db.query(
        `update stock_reservation r set status = 'expired', "releasedAt" = now(), "updatedAt" = now()
          where r.status = 'active' and r."orderId" = (select id from customer_order where number = $1)
        returning r."variantId", r."warehouseId", r.quantity`,
        [number],
      );
      for (const row of rows.rows) {
        await db.query(
          `update inventory_item set reserved = reserved - $3::bigint, "updatedAt" = now()
            where "variantId" = $1 and "warehouseId" = $2`,
          [row.variantId, row.warehouseId, row.quantity],
        );
      }
      await db.query("COMMIT");
      return rows.rowCount ?? 0;
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  });
}

/** Un alt client cumpără tot stocul rămas al variantei (angajare directă, fără comandă a testului). */
export async function takeE2eCartStock(variantId: string): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `update inventory_item set committed = physical - reserved, "updatedAt" = now() where "variantId" = $1`,
      [variantId],
    );
  });
}

/** Curăță stocul gestionat al produselor din coș ale testelor (mișcările sunt jurnal imuabil: triggerul se oprește doar aici). */
export async function removeE2eCartStock(variantIds: readonly string[]): Promise<void> {
  if (variantIds.length === 0) return;
  await withClient(async (db) => {
    await db.query("BEGIN");
    try {
      await db.query(
        'ALTER TABLE "stock_movement" DISABLE TRIGGER "stock_movement_no_update_delete"',
      );
      await db.query(`delete from stock_movement where "variantId" = any($1::text[])`, [
        variantIds,
      ]);
      await db.query(
        'ALTER TABLE "stock_movement" ENABLE TRIGGER "stock_movement_no_update_delete"',
      );
      await db.query(`delete from inventory_item where "variantId" = any($1::text[])`, [
        variantIds,
      ]);
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  });
}

/** Emite un jeton «reîncearcă plata» pentru comandă (doar amprenta ajunge în bază, ca în aplicație); întoarce jetonul în clar. */
export async function issueE2eRetryToken(number: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await withClient(async (db) => {
    await db.query(
      `insert into payment_retry_token (id, "orderId", "tokenHash", "expiresAt")
       select gen_random_uuid()::text, id, $2, "paymentRetryDeadlineAt" from customer_order where number = $1`,
      [number, createHash("sha256").update(token).digest("hex")],
    );
  });
  return token;
}

// ------------------------------------------------------------------------------------------------- livrare și AWB (Faza 12)

/**
 * Activează curierul DEMO și îl alege pentru tarife și AWB (doar în baza de test; DEMO cere E2E_HARNESS=1 pe server). Ofertele lui au
 * aceleași coduri și prețuri ca tarifele DEMO (`demo:courier`), deci alte specuri nu observă schimbarea. Orice spec care o apelează
 * apelează `removeE2eDemoCarrier()` în `afterAll`.
 */
export async function seedE2eDemoCarrier(): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `insert into integration (id, type, provider, config, "isActive", "updatedAt")
       values (gen_random_uuid()::text, 'shipping', 'demo', '{"mode":"test"}'::jsonb, true, now())
       on conflict (type, provider) do update set "isActive" = true, "updatedAt" = now()`,
    );
  });
  await setE2eSettings({ "shipping.carrier": "demo" });
}

/** Starea comună a curierului DEMO (rândul `integration` de tip livrare și alegerea curierului); un singur rând pentru toată baza. */
export async function removeE2eDemoCarrier(): Promise<void> {
  await withClient(async (db) => {
    await db.query(`delete from integration where type = 'shipping'`);
  });
  await clearE2eSettings(["shipping.carrier"]);
}

/** Setările transportului paletizat modificate de un spec (aduse la valorile implicite din registru). */
export async function clearE2ePalletSettings(): Promise<void> {
  await clearE2eSettings([
    "shipping.palletPriceMinor",
    "shipping.palletSwitchThresholdMinor",
    "shipping.palletMaxWeightGrams",
    "shipping.palletMaxVolumeCm3",
    "shipping.manualCarriers",
  ]);
}

/** Expedierile unei comenzi (după număr), cu starea fiecăreia: pentru a verifica ce a scris interfața în baza de test. */
export async function readE2eShipments(number: string): Promise<
  Array<{
    kind: string;
    mode: string;
    provider: string | null;
    carrier: string;
    awb: string;
    status: string;
    codAmountMinor: number;
  }>
> {
  return withClient(async (db) => {
    const rows = await db.query(
      `select s.kind, s.mode, s.provider, s.carrier, s.awb, s.status, s."codAmountMinor"
         from shipment s join customer_order o on o.id = s."orderId" where o.number = $1 order by s."createdAt", s.id`,
      [number],
    );
    return rows.rows as Array<{
      kind: string;
      mode: string;
      provider: string | null;
      carrier: string;
      awb: string;
      status: string;
      codAmountMinor: number;
    }>;
  });
}

// ------------------------------------------------------------------------------------------- facturare (Faza 13)

/**
 * Activează furnizorul DEMO de facturare și îl alege (`invoicing.provider = demo`). DEMO cere E2E_HARNESS=1 pe server. Niciun test nu
 * emite o factură reală: documentele se pun direct în bază cu `seedE2eInvoice` (starea engine-ului e acoperită de testele de
 * integrare), iar PDF-ul vine de la furnizorul simulat, marcat «SIMULAT, nu este document fiscal».
 */
export async function seedE2eDemoInvoicing(): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `insert into integration (id, type, provider, config, "isActive", "updatedAt")
       values (gen_random_uuid()::text, 'invoicing', 'demo', '{"mode":"test"}'::jsonb, true, now())
       on conflict (type, provider) do update set "isActive" = true, "updatedAt" = now()`,
    );
  });
  await setE2eSettings({ "invoicing.provider": "demo" });
}

/** Starea comună a facturării DEMO (rândul de integrare și alegerea furnizorului); se apelează în `afterAll` de cine a seedat-o. */
export async function removeE2eDemoInvoicing(): Promise<void> {
  await withClient(async (db) => {
    await db.query(`delete from integration where type = 'invoicing'`);
  });
  await clearE2eSettings(["invoicing.provider", "invoicing.shippingLabel"]);
}

export interface E2eInvoiceRow {
  id: string;
  kind: string;
  docKey: string;
  status: string;
  attempts: number;
  series: string | null;
  number: string | null;
  simulated: boolean;
  lastErrorCode: string | null;
  totalMinor: number;
  taxMinor: number;
}

/** Documentele fiscale ale unei comenzi, în ordinea creării. */
export async function readE2eInvoices(orderNumber: string): Promise<E2eInvoiceRow[]> {
  return withClient(async (db) => {
    const found = await db.query(
      `select i.id, i.kind, i."docKey", i.status, i.attempts, i.series, i.number, i.simulated, i."lastErrorCode",
              i."totalMinor", i."taxMinor"
         from invoice i join customer_order o on o.id = i."orderId" where o.number = $1 order by i."createdAt", i.id`,
      [orderNumber],
    );
    return found.rows as E2eInvoiceRow[];
  });
}

/**
 * Trece un document din coadă în starea dorită, ca și cum lucrătorul l-ar fi procesat (cine îl folosește ține coada de facturi pe loc):
 * `issued` (document DEMO emis, SIMULAT) sau `failed` (cu cod de rezultat nesigur sau de refuz). Doar pentru documente create de
 * aplicație la plasarea comenzii; nu emite nimic real.
 */
export async function setE2eInvoiceState(
  orderNumber: string,
  docKey: string,
  state: { status: "issued" } | { status: "failed"; code: string; message: string },
): Promise<void> {
  await withClient(async (db) => {
    if (state.status === "issued") {
      const seq = String(Date.now()).slice(-9);
      await db.query(
        `update invoice set status = 'issued', provider = 'demo', simulated = true, series = 'DEMO', number = $3,
                "providerRef" = $3, "issuedAt" = now(), "efacturaStatus" = case when kind = 'proforma' then 'not_applicable' else 'pending' end,
                attempts = attempts + 1, "lastErrorCode" = null, "lastError" = null
          where "docKey" = $2 and "orderId" in (select id from customer_order where number = $1)`,
        [orderNumber, docKey, seq],
      );
    } else {
      await db.query(
        `update invoice set status = 'failed', attempts = attempts + 1, "lastErrorCode" = $3, "lastError" = $4
          where "docKey" = $2 and "orderId" in (select id from customer_order where number = $1)`,
        [orderNumber, docKey, state.code, state.message],
      );
    }
  });
}

// ---------------------------------------------------------------------------------------------------- cont client și retururi (Faza 14)

export interface E2eAccountOrder {
  orderId: string;
  orderNumber: string;
  lineId: string;
  email: string;
}

/**
 * O comandă LIVRATĂ și plătită (ramburs încasat), legată de contul clientului prin `customerId`, cu 3 bucăți dintr-un produs de test.
 * Emailul comenzii poartă tag-ul (`…-<tag>@e2e-comanda.invalid`), deci o șterge `removeE2eOrders({ tag })`. Se scrie într-o singură
 * tranzacție (baza cere cel puțin o linie și sume coerente la comitere). `deliveredDaysAgo` = `null`: fără livrare (returul nu se poate cere).
 */
export async function seedE2eAccountOrder(input: {
  tag: string;
  key: string;
  customerEmail: string;
  variantSku: string;
  unitPriceMinor: number;
  deliveredDaysAgo: number | null;
  status?: string;
}): Promise<E2eAccountOrder> {
  assertE2eTag(input.tag);
  const email = `cont-${input.key}-${input.tag}${E2E_ORDER_EMAIL_DOMAIN}`;
  const number = `E2E-${input.tag}-${input.key}`.toUpperCase();
  const quantity = 30_000; // 3 bucăți
  const total = input.unitPriceMinor * 3;
  const tax = Math.round((total * 21) / 121);
  return withClient(async (db) => {
    const user = await db.query(`select id from "user" where email = $1`, [input.customerEmail]);
    const userId = user.rows[0]?.id as string | undefined;
    if (!userId) throw new Error(`Clientul de test ${input.customerEmail} nu există`);
    const channel = await db.query(`select id from sales_channel order by "createdAt" limit 1`);
    const channelId = channel.rows[0]?.id as string | undefined;
    if (!channelId) throw new Error("Nu există niciun canal de vânzare în baza de test");
    const variant = await db.query(
      `select v.id, p.title from product_variant v join product p on p.id = v."productId" where v.sku = $1`,
      [input.variantSku],
    );
    const variantId = variant.rows[0]?.id as string | undefined;
    if (!variantId) throw new Error(`Varianta ${input.variantSku} nu există`);
    await db.query("begin");
    try {
      const order = await db.query(
        `insert into customer_order (id, number, "channelId", "customerId", email, phone, status, "paymentStatus", "fulfillmentStatus",
           "subtotalMinor", "shippingMinor", "taxMinor", "totalMinor", "taxRateBps", "shippingMethodCode", "shippingSnapshot", "paymentMethod",
           "termsAcceptedAt", "termsConsentText", "termsConsentVersion", "idempotencyKey", "updatedAt")
         values (gen_random_uuid()::text, $1, $2, $3, $4, '0722000000', $5, 'paid', $6, $7, 0, $8, $7, 2100, 'courier',
           '{"kind":"courier"}'::jsonb, 'cod', now(), 'Sunt de acord', 't', gen_random_uuid()::text, now()) returning id`,
        [
          number,
          channelId,
          userId,
          email,
          input.status ?? "confirmed",
          input.deliveredDaysAgo === null ? "unfulfilled" : "delivered",
          total,
          tax,
        ],
      );
      const orderId = order.rows[0]?.id as string;
      const line = await db.query(
        `insert into order_line (id, "orderId", "variantId", sku, title, quantity, "unitSymbol", "unitDecimals", "unitPriceMinor",
           "lineTotalMinor", "netMinor", "taxMinor", "taxRateBps", "stockState", "shippingClass", "productSnapshot")
         values (gen_random_uuid()::text, $1, $2, $3, $4, $5, 'buc', 0, $6, $7, $8, $9, 2100, 'in_stock', 'standard', '{}'::jsonb) returning id`,
        [
          orderId,
          variantId,
          input.variantSku,
          variant.rows[0]?.title as string,
          quantity,
          input.unitPriceMinor,
          total,
          total - tax,
          tax,
        ],
      );
      await db.query(
        `insert into payment (id, "orderId", provider, method, "amountMinor", status, "capturedAt", "capturedAmountMinor", "capturedCurrency", "updatedAt")
         values (gen_random_uuid()::text, $1, 'cod', 'cod', $2, 'paid', now(), $2, 'RON', now())`,
        [orderId, total],
      );
      await db.query(
        `insert into order_event (id, "orderId", type, message, "createdAt") values (gen_random_uuid()::text, $1, 'order.placed', 'Comanda a fost plasată', now() - interval '10 days')`,
        [orderId],
      );
      if (input.deliveredDaysAgo !== null) {
        await db.query(
          `insert into order_event (id, "orderId", type, message, "createdAt")
           values (gen_random_uuid()::text, $1, 'order.delivered', 'Livrată', now() - ($2::int * interval '1 day'))`,
          [orderId, input.deliveredDaysAgo],
        );
      }
      await db.query("commit");
      return { orderId, orderNumber: number, lineId: line.rows[0]?.id as string, email };
    } catch (error) {
      await db.query("rollback");
      throw error;
    }
  });
}

// --- tabla de comenzi (mini-faza `admin-panou-comenzi`) ---------------------------------------------------------------

/** O comandă de probă într-o stare anume; datele sunt relative la acum, iar numele sunt inventate. */
export interface E2eBoardOrderSpec {
  key: string;
  name: string;
  status: "pending" | "confirmed" | "processing" | "cancelled" | "returned";
  fulfillment: "unfulfilled" | "fulfilled" | "in_transit" | "delivered" | "returned" | "cancelled";
  method: "cod" | "bank_transfer";
  paid?: boolean;
  pickup?: boolean;
  supplier?: boolean;
  /** Plată care cere atenție (sumă nepotrivită). */
  attention?: boolean;
  /** Câte produse diferite (linii). */
  lines?: number;
  hoursAgo: number;
}

export const E2E_BOARD_ORDERS: readonly E2eBoardOrderSpec[] = [
  {
    key: "p1",
    name: "Ana Probă",
    status: "pending",
    fulfillment: "unfulfilled",
    method: "bank_transfer",
    hoursAgo: 2,
  },
  {
    key: "p2",
    name: "Bogdan Probă",
    status: "pending",
    fulfillment: "unfulfilled",
    method: "bank_transfer",
    hoursAgo: 30,
  },
  {
    key: "g1",
    name: "Carmen Probă",
    status: "confirmed",
    fulfillment: "unfulfilled",
    method: "cod",
    lines: 3,
    hoursAgo: 3,
  },
  {
    key: "g2",
    name: "Dan Probă",
    status: "confirmed",
    fulfillment: "unfulfilled",
    method: "cod",
    hoursAgo: 8,
  },
  {
    key: "g3",
    name: "Elena Probă",
    status: "confirmed",
    fulfillment: "unfulfilled",
    method: "bank_transfer",
    paid: true,
    supplier: true,
    hoursAgo: 26,
  },
  {
    key: "g4",
    name: "Florin Probă",
    status: "confirmed",
    fulfillment: "unfulfilled",
    method: "cod",
    attention: true,
    hoursAgo: 50,
  },
  {
    key: "r1",
    name: "Gina Probă",
    status: "processing",
    fulfillment: "unfulfilled",
    method: "cod",
    hoursAgo: 5,
  },
  {
    key: "r2",
    name: "Horia Probă",
    status: "processing",
    fulfillment: "unfulfilled",
    method: "cod",
    pickup: true,
    hoursAgo: 28,
  },
  {
    key: "r3",
    name: "Ioana Probă",
    status: "processing",
    fulfillment: "fulfilled",
    method: "cod",
    hoursAgo: 52,
  },
  {
    key: "t1",
    name: "Lucian Probă",
    status: "processing",
    fulfillment: "in_transit",
    method: "cod",
    hoursAgo: 74,
  },
  {
    key: "t2",
    name: "Maria Probă",
    status: "processing",
    fulfillment: "in_transit",
    method: "bank_transfer",
    paid: true,
    hoursAgo: 80,
  },
  {
    key: "d1",
    name: "Nicu Probă",
    status: "processing",
    fulfillment: "delivered",
    method: "cod",
    paid: true,
    hoursAgo: 120,
  },
  {
    key: "d2",
    name: "Oana Probă",
    status: "processing",
    fulfillment: "delivered",
    method: "cod",
    paid: true,
    hoursAgo: 190,
  },
  {
    key: "x1",
    name: "Petru Probă",
    status: "cancelled",
    fulfillment: "unfulfilled",
    method: "cod",
    hoursAgo: 96,
  },
];

/** Numărul unei comenzi de probă de pe tablă. */
export const e2eBoardNumber = (tag: string, key: string): string =>
  `E2E-${tag}-${key}`.toUpperCase();

/**
 * Comenzile tablei, scrise direct (ca `seedE2eAccountOrder`): stări pe care fluxul de checkout le-ar atinge greu într-un
 * test. Se curăță cu `removeE2eOrders({ tag })`.
 */
export async function seedE2eBoardOrders(input: {
  tag: string;
  variantSku: string;
  unitPriceMinor: number;
  orders?: readonly E2eBoardOrderSpec[];
}): Promise<void> {
  assertE2eTag(input.tag);
  const orders = input.orders ?? E2E_BOARD_ORDERS;
  await withClient(async (db) => {
    const channel = await db.query(`select id from sales_channel order by "createdAt" limit 1`);
    const channelId = channel.rows[0]?.id as string | undefined;
    if (!channelId) throw new Error("Nu există niciun canal de vânzare în baza de test");
    const variant = await db.query(
      `select v.id, p.title from product_variant v join product p on p.id = v."productId" where v.sku = $1`,
      [input.variantSku],
    );
    const variantId = variant.rows[0]?.id as string | undefined;
    if (!variantId) throw new Error(`Varianta ${input.variantSku} nu există`);
    const title = variant.rows[0]?.title as string;
    const place = await db.query(
      `select l.code as locality, l.name as "localityName", c.code as county, c.name as "countyName"
         from siruta_unit l join siruta_unit c on c."countyCode" = l."countyCode" and c.level = 1
        where l.level = 3 order by l.code limit 1`,
    );
    const siruta = place.rows[0] as
      { locality: number; localityName: string; county: number; countyName: string } | undefined;
    if (!siruta) throw new Error("Nomenclatorul SIRUTA lipsește din baza de test");

    for (const spec of orders) {
      const quantity = 10_000; // 1 bucată pe linie
      const lines = spec.lines ?? 1;
      const total = input.unitPriceMinor * lines;
      const lineTax = Math.round((input.unitPriceMinor * 21) / 121);
      // TVA-ul comenzii e suma TVA-urilor pe linii (triggerul de integritate din bază)
      const tax = lineTax * lines;
      const paid = spec.paid === true;
      await db.query("begin");
      try {
        const order = await db.query(
          `insert into customer_order (id, number, "channelId", email, phone, status, "paymentStatus", "fulfillmentStatus",
             "subtotalMinor", "shippingMinor", "taxMinor", "totalMinor", "taxRateBps", "shippingMethodCode", "shippingSnapshot",
             "paymentMethod", "reservationExpiresAt", "cancelledAt", "supplierMarkedAt", "supplierMarkedBy", "placedAt",
             "termsAcceptedAt", "termsConsentText", "termsConsentVersion", "idempotencyKey", "updatedAt")
           values (gen_random_uuid()::text, $1, $2, $3, '0722000000', $4, $5, $6, $7, 0, $8, $7, 2100, $9, $10::jsonb,
             $11, case when $11 = 'bank_transfer' then now() + interval '3 days' end,
             case when $4 = 'cancelled' then now() end, case when $12 then now() end, case when $12 then 'test' end,
             now() - ($13::int * interval '1 hour'), now(), 'Sunt de acord', 't', gen_random_uuid()::text, now())
           returning id`,
          [
            e2eBoardNumber(input.tag, spec.key),
            channelId,
            `cont-${spec.key}-${input.tag}${E2E_ORDER_EMAIL_DOMAIN}`,
            spec.status,
            paid ? "paid" : "pending",
            spec.fulfillment,
            total,
            tax,
            spec.pickup ? "pickup" : "courier",
            JSON.stringify({ kind: spec.pickup ? "pickup" : "courier" }),
            spec.method,
            spec.supplier === true,
            spec.hoursAgo,
          ],
        );
        const orderId = order.rows[0]?.id as string;
        for (const kind of ["shipping", "billing"]) {
          await db.query(
            `insert into address (id, "orderId", kind, "fullName", phone, "countySirutaCode", "countyName",
               "localitySirutaCode", "localityName", street, "postalCode")
             values (gen_random_uuid()::text, $1, $2, $3, '0722000000', $4, $5, $6, $7, 'Strada Probei 1', '000000')`,
            [
              orderId,
              kind,
              spec.name,
              siruta.county,
              siruta.countyName,
              siruta.locality,
              siruta.localityName,
            ],
          );
        }
        for (let index = 0; index < lines; index += 1) {
          await db.query(
            `insert into order_line (id, "orderId", "variantId", sku, title, quantity, "unitSymbol", "unitDecimals",
               "unitPriceMinor", "lineTotalMinor", "netMinor", "taxMinor", "taxRateBps", "stockState", "shippingClass",
               "productSnapshot", "createdAt")
             values (gen_random_uuid()::text, $1, $2, $3, $4, $5, 'buc', 0, $6, $6, $7, $8, 2100, 'in_stock', 'standard',
               '{}'::jsonb, now() + ($9::int * interval '1 millisecond'))`,
            [
              orderId,
              index === 0 ? variantId : null,
              index === 0 ? input.variantSku : `${input.variantSku}-${index}`,
              index === 0 ? title : `${title} ${index + 1}`,
              quantity,
              input.unitPriceMinor,
              input.unitPriceMinor - lineTax,
              lineTax,
              index,
            ],
          );
        }
        await db.query(
          `insert into payment (id, "orderId", provider, method, "amountMinor", status, "capturedAt", "capturedAmountMinor",
             "capturedCurrency", "attentionReason", "attentionAt", "updatedAt")
           values (gen_random_uuid()::text, $1, $2, $2, $3, $4, case when $4 = 'paid' then now() end,
             case when $4 = 'paid' then $3::int end, case when $4 = 'paid' then 'RON' end, $5,
             case when $5::text is not null then now() end, now())`,
          [
            orderId,
            spec.method,
            total,
            paid ? "paid" : "pending",
            spec.attention ? "amount_mismatch" : null,
          ],
        );
        await db.query(
          `insert into order_event (id, "orderId", type, message, "createdAt")
           values (gen_random_uuid()::text, $1, 'order.placed', 'Comanda a fost plasată', now() - ($2::int * interval '1 hour'))`,
          [orderId, spec.hoursAgo],
        );
        await db.query("commit");
      } catch (error) {
        await db.query("rollback");
        throw error;
      }
    }
  });
}

/** O notă internă pe comandă (nu trebuie să apară niciodată în contul clientului). */
export async function setE2eOrderSecrets(
  orderId: string,
  secrets: { adminNote: string; supplierName: string },
): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `update customer_order set "adminNote" = $2, "supplierName" = $3, "supplierMarkedAt" = now(), "supplierMarkedBy" = 'e2e' where id = $1`,
      [orderId, secrets.adminNote, secrets.supplierName],
    );
  });
}

export interface E2eReturnState {
  status: string;
  refundProductsMinor: number | null;
  stornoState: string | null;
  itemCount: number;
  restocked: number;
}

export async function readE2eReturn(returnId: string): Promise<E2eReturnState | null> {
  return withClient(async (db) => {
    const row = await db.query(
      `select r.status, r."refundProductsMinor", r."stornoState",
              (select count(*)::int from return_item i where i."returnId" = r.id) as items,
              (select count(*)::int from return_item i where i."returnId" = r.id and i."restockedAt" is not null) as restocked
       from return_request r where r.id = $1`,
      [returnId],
    );
    const r = row.rows[0];
    return r
      ? {
          status: r.status as string,
          refundProductsMinor: (r.refundProductsMinor as number | null) ?? null,
          stornoState: (r.stornoState as string | null) ?? null,
          itemCount: r.items as number,
          restocked: r.restocked as number,
        }
      : null;
  });
}

/** Numărul de retururi ale unui client (după emailul contului) și ale unei comenzi. */
export async function countE2eReturnsOfOrder(orderId: string): Promise<number> {
  return withClient(async (db) => {
    const row = await db.query(
      `select count(*)::int as n from return_request where "orderId" = $1`,
      [orderId],
    );
    return (row.rows[0]?.n as number) ?? 0;
  });
}

// ------------------------------------------------------------------------------------------------ produse digitale (Faza 14b)

export interface E2eDigitalProduct {
  productId: string;
  variantId: string;
  slug: string;
  title: string;
  sku: string;
}

/** Un produs digital ACTIV, cu extensia digitală (acces pe viață, limita de descărcări dată) și variantă; urmărit pentru ștergere. */
export async function seedE2eDigitalProduct(
  tag: string,
  key: string,
  options: { maxDownloads: number | null; price?: number },
): Promise<E2eDigitalProduct> {
  assertE2eTag(tag);
  const slug = `e2e-dig-${tag}-${key}`;
  const title = `Curs digital ${key} ${tag}`;
  const sku = `E2E-DIG-${tag}-${key}`.toUpperCase();
  trackedProducts.add(slug);
  return withClient(async (db) => {
    const product = await db.query(
      `insert into product (id, slug, title, status, type, "manageStock", "stockStatus", "publishedAt", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, 'active', 'digital', false, 'instock', now(), now()) returning id`,
      [slug, title],
    );
    const productId = product.rows[0]?.id as string;
    const variant = await db.query(
      `insert into product_variant (id, "productId", sku, price, "isDefault", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, $3, true, now()) returning id`,
      [productId, sku, options.price ?? 9_900],
    );
    await db.query(
      `insert into digital_product ("productId", "maxDownloads", "updatedAt") values ($1, $2, now())`,
      [productId, options.maxDownloads],
    );
    return { productId, variantId: variant.rows[0]?.id as string, slug, title, sku };
  });
}

export interface E2eDigitalOrder {
  orderId: string;
  orderNumber: string;
  /** Jetonul dreptului de acces (`null` cât accesul nu e acordat). */
  token: string | null;
}

/**
 * O comandă cu o linie digitală, legată de cont prin `customerId` (plata la livrare). Cu `granted` are și dreptul de acces (jeton
 * generat aici); fără, comanda e «în așteptarea livrării». Se șterge pe tag odată cu comenzile; dreptul cade în cascadă.
 */
export async function seedE2eDigitalOrder(input: {
  tag: string;
  key: string;
  customerEmail: string;
  product: E2eDigitalProduct;
  granted: boolean;
}): Promise<E2eDigitalOrder> {
  assertE2eTag(input.tag);
  const email = `dig-${input.key}-${input.tag}${E2E_ORDER_EMAIL_DOMAIN}`;
  const number = `E2E-${input.tag}-${input.key}`.toUpperCase();
  const total = 9_900;
  const tax = Math.round((total * 21) / 121);
  return withClient(async (db) => {
    const user = await db.query(`select id from "user" where email = $1`, [input.customerEmail]);
    const userId = user.rows[0]?.id as string | undefined;
    if (!userId) throw new Error(`Clientul de test ${input.customerEmail} nu există`);
    const channel = await db.query(`select id from sales_channel order by "createdAt" limit 1`);
    const channelId = channel.rows[0]?.id as string | undefined;
    if (!channelId) throw new Error("Nu există niciun canal de vânzare în baza de test");
    const token = input.granted ? randomBytes(32).toString("base64url") : null;
    await db.query("begin");
    try {
      const order = await db.query(
        `insert into customer_order (id, number, "channelId", "customerId", email, phone, status, "paymentStatus", "fulfillmentStatus",
           "subtotalMinor", "shippingMinor", "taxMinor", "totalMinor", "taxRateBps", "shippingMethodCode", "shippingSnapshot", "paymentMethod",
           "termsAcceptedAt", "termsConsentText", "termsConsentVersion", "digitalConsentAt", "digitalConsentText", "digitalConsentVersion",
           "idempotencyKey", "updatedAt")
         values (gen_random_uuid()::text, $1, $2, $3, $4, '0722000000', 'confirmed', 'pending', $5, $6, 0, $7, $6, 2100, 'digital',
           '{"kind":"digital"}'::jsonb, 'cod', now(), 'Sunt de acord', 't', now(), 'Solicit livrarea imediată', 'e2e',
           gen_random_uuid()::text, now()) returning id`,
        [number, channelId, userId, email, input.granted ? "fulfilled" : "unfulfilled", total, tax],
      );
      const orderId = order.rows[0]?.id as string;
      const line = await db.query(
        `insert into order_line (id, "orderId", "variantId", sku, title, quantity, "unitSymbol", "unitDecimals", "unitPriceMinor",
           "lineTotalMinor", "netMinor", "taxMinor", "taxRateBps", "stockState", "shippingClass", "productSnapshot", "isDigital")
         values (gen_random_uuid()::text, $1, $2, $3, $4, 10000, 'buc', 0, $5, $5, $6, $7, 2100, 'in_stock', 'standard', $8::jsonb, true)
         returning id`,
        [
          orderId,
          input.product.variantId,
          input.product.sku,
          input.product.title,
          total,
          total - tax,
          tax,
          JSON.stringify({ productId: input.product.productId }),
        ],
      );
      if (token) {
        await db.query(
          `insert into digital_entitlement (id, "orderId", "orderLineId", "customerId", "productId", "accessToken", "grantReason",
             "maxDownloads", "updatedAt")
           select gen_random_uuid()::text, $1, $2, $3, $4, $5, 'delivery', dp."maxDownloads", now()
           from digital_product dp where dp."productId" = $4`,
          [orderId, line.rows[0]?.id as string, userId, input.product.productId, token],
        );
      }
      await db.query("commit");
      return { orderId, orderNumber: number, token };
    } catch (error) {
      await db.query("rollback");
      throw error;
    }
  });
}

export interface E2eEntitlement {
  downloadCount: number;
  maxDownloads: number | null;
  revoked: boolean;
}

export async function readE2eEntitlement(orderId: string): Promise<E2eEntitlement | null> {
  return withClient(async (db) => {
    const row = await db.query(
      `select "downloadCount", "maxDownloads", "revokedAt" is not null as revoked from digital_entitlement where "orderId" = $1`,
      [orderId],
    );
    const found = row.rows[0] as
      { downloadCount: number; maxDownloads: number | null; revoked: boolean } | undefined;
    return found
      ? {
          downloadCount: found.downloadCount,
          maxDownloads: found.maxDownloads,
          revoked: found.revoked,
        }
      : null;
  });
}

export async function revokeE2eEntitlement(orderId: string): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `update digital_entitlement set "revokedAt" = now(), "revokedReason" = 'Rambursat (test)' where "orderId" = $1`,
      [orderId],
    );
  });
}

/** Modulele unui produs digital (id, titlu, preview), în ordine; pentru ce a încărcat testul din admin. */
export async function readE2eDigitalAssets(
  productId: string,
): Promise<Array<{ id: string; title: string; type: string; isPreview: boolean }>> {
  return withClient(async (db) => {
    const rows = await db.query(
      `select id, title, type, "isPreview" from digital_asset where "productId" = $1 order by position, id`,
      [productId],
    );
    return rows.rows as Array<{ id: string; title: string; type: string; isPreview: boolean }>;
  });
}

// ───────────────────────── Faza 15: grupuri de clienți și prețuri NIR ─────────────────────────

export interface E2eGroup {
  id: string;
  slug: string;
  name: string;
}

const E2E_GROUP_PREFIX = "e2e-grup-";

/** Un grup de clienți al testului (slug `e2e-grup-<tag>-<cheie>`). Se șterge cu `removeE2eCustomerGroups(tag)`. */
export async function seedE2eCustomerGroup(
  tag: string,
  key: string,
  spec: {
    name?: string;
    pricingType: "none" | "discount" | "cost_plus";
    discountBps?: number;
    markupBps?: number;
    stacksWithSalePrice?: boolean;
    earnsLoyaltyPoints?: boolean;
    tone?: "neutral" | "info" | "success" | "warning" | "danger";
  },
): Promise<E2eGroup> {
  assertE2eTag(tag);
  const slug = `${E2E_GROUP_PREFIX}${tag}-${key}`;
  const name = spec.name ?? `Grup ${key} ${tag}`;
  return withClient(async (db) => {
    const row = await db.query(
      `insert into customer_group (id, name, slug, "pricingType", "discountBps", "markupBps", "stacksWithSalePrice",
                                   "earnsLoyaltyPoints", tone, "sortOrder", "updatedAt")
       values (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, $7, $8, 900, now()) returning id`,
      [
        name,
        slug,
        spec.pricingType,
        spec.discountBps ?? null,
        spec.markupBps ?? null,
        spec.stacksWithSalePrice ?? false,
        spec.earnsLoyaltyPoints ?? true,
        spec.tone ?? "neutral",
      ],
    );
    return { id: row.rows[0]?.id as string, slug, name };
  });
}

/** Asigură grupul de sistem «Client standard» (baza E2E poate fi doar migrată, fără seed). */
export async function ensureE2eSystemGroup(): Promise<void> {
  await withClient(async (db) => {
    const found = await db.query(`select id from customer_group where "isSystem" = true`);
    if (found.rows.length > 0) return;
    await db.query(
      `insert into customer_group (id, name, slug, "pricingType", "isSystem", "sortOrder", "updatedAt")
       values (gen_random_uuid()::text, 'Client standard', 'client-standard', 'none', true, 0, now())
       on conflict (slug) do nothing`,
    );
  });
}

/** Mută un client (după email) în grup, direct în bază (fără UI). `null` = fără grup. */
export async function setE2eUserGroup(email: string, groupId: string | null): Promise<void> {
  await withClient(async (db) => {
    await db.query(`update "user" set "customerGroupId" = $2 where email = $1`, [email, groupId]);
  });
}

export async function readE2eUserGroup(email: string): Promise<string | null> {
  return withClient(async (db) => {
    const row = await db.query(`select "customerGroupId" from "user" where email = $1`, [email]);
    return (row.rows[0]?.customerGroupId as string | null | undefined) ?? null;
  });
}

/** Numărul de rânduri de audit ale acțiunii pe entitate, pentru verificarea «fără date personale» în conținutul lor. */
export async function readE2eGroupAudit(action: string): Promise<string[]> {
  return withClient(async (db) => {
    const rows = await db.query(
      `select coalesce("before"::text, '') || ' ' || coalesce("after"::text, '') as dump from audit_log
        where action = $1 order by "createdAt" desc limit 20`,
      [action],
    );
    return rows.rows.map((row) => row.dump as string);
  });
}

/**
 * Scoate grupurile testului: mută clienții din ele în «fără grup» și șterge grupurile. Comenzile care le folosesc se șterg ÎNAINTE
 * (`removeE2eOrders({ tag })`), pentru că o comandă blochează ștergerea grupului.
 */
export async function removeE2eCustomerGroups(tag: string): Promise<void> {
  assertE2eTag(tag);
  const pattern = `${E2E_GROUP_PREFIX}${tag}-%`;
  await withClient(async (db) => {
    await db.query(
      `update "user" set "customerGroupId" = null
        where "customerGroupId" in (select id from customer_group where slug like $1)`,
      [pattern],
    );
    await db.query(`delete from customer_group where slug like $1`, [pattern]);
  });
}

/** Grupurile create din interfață de un test (nume cu tag): se curăță după nume. */
export async function removeE2eGroupsByName(tag: string): Promise<void> {
  assertE2eTag(tag);
  await withClient(async (db) => {
    await db.query(
      `update "user" set "customerGroupId" = null
        where "customerGroupId" in (select id from customer_group where name like $1 and not "isSystem")`,
      [`%${tag}%`],
    );
    await db.query(`delete from customer_group where name like $1 and not "isSystem"`, [
      `%${tag}%`,
    ]);
  });
}

/** Prețul de achiziție al unei variante (după SKU), direct în bază: DOAR pentru pregătirea testelor. */
export async function setE2eVariantCost(
  sku: string,
  cost: { minor: number; day: string } | null,
): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `update product_variant set "costPrice" = $2, "costPriceDate" = $3::date where sku = $1`,
      [sku, cost?.minor ?? null, cost?.day ?? null],
    );
  });
}

export async function readE2eVariantCost(sku: string): Promise<{
  costPrice: number | null;
  costDay: string | null;
  history: number;
  importIds: string[];
}> {
  return withClient(async (db) => {
    const row = await db.query(
      `select id, "costPrice", to_char("costPriceDate", 'YYYY-MM-DD') as day from product_variant where sku = $1`,
      [sku],
    );
    const found = row.rows[0] as
      { id: string; costPrice: number | null; day: string | null } | undefined;
    if (!found) return { costPrice: null, costDay: null, history: 0, importIds: [] };
    const history = await db.query(
      `select "importId" from cost_price_history where "variantId" = $1 order by "createdAt"`,
      [found.id],
    );
    return {
      costPrice: found.costPrice,
      costDay: found.day,
      history: history.rows.length,
      importIds: history.rows.map((r) => r.importId as string),
    };
  });
}

/** Importurile NIR ale unui test (numele fișierului începe cu `e2e-<tag>`) și rândurile lor de istoric. */
export async function removeE2eNirImports(tag: string): Promise<void> {
  assertE2eTag(tag);
  await withClient(async (db) => {
    await db.query(`delete from nir_import where "fileName" like $1`, [`e2e-${tag}%`]);
  });
}

/** Un produs ACTIV cu variantă, pentru NIR (fără cost). Întoarce SKU-ul. */
export async function readE2eNirImportRow(fileNamePrefix: string): Promise<{
  status: string;
  itemCount: number;
  processedItems: number;
} | null> {
  return withClient(async (db) => {
    const row = await db.query(
      `select status, "itemCount", "processedItems" from nir_import where "fileName" like $1 order by "createdAt" desc limit 1`,
      [`${fileNamePrefix}%`],
    );
    return (
      (row.rows[0] as { status: string; itemCount: number; processedItems: number } | undefined) ??
      null
    );
  });
}

// ------------------------------------------------------------------------------------------- puncte de loialitate (Faza 15b)

/** Setările pe care le scriu specurile de puncte; `disableE2eLoyalty` le șterge pe toate (revin la implicit). */
export const E2E_LOYALTY_SETTINGS = [
  "loyalty.enabled",
  "loyalty.vatMode",
  "loyalty.releasedGraceDays",
] as const;

/** Pornește programul (flag, activ, tratament `base_reduced`). Stare comună: doar din specul care rulează singur. */
export async function enableE2eLoyalty(): Promise<void> {
  await setE2eSettings({ "loyalty.enabled": true, "loyalty.vatMode": "base_reduced" });
  await setE2eFeatureFlag("loyalty", true);
}

/**
 * Șterge conturile de puncte ale utilizatorilor de TEST (cu loturile și mișcările lor). Doar din specuri din proiectul izolat, care
 * rulează singure: oprirea funcției de puncte cere să nu mai existe sold.
 */
export async function removeE2eLoyaltyAccounts(): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `delete from loyalty_account where "customerId" in
         (select id from "user" where email like '%@example.test' or email like $1)`,
      [`%${E2E_ORDER_EMAIL_DOMAIN}`],
    );
  });
}

export async function disableE2eLoyalty(): Promise<void> {
  await clearE2eSettings(E2E_LOYALTY_SETTINGS);
  await setE2eFeatureFlag("loyalty", false);
}

/** Soldul contului de puncte al unui client de test (0 fără cont). */
export async function readE2eLoyaltyBalance(email: string): Promise<number> {
  return withClient(async (db) => {
    const result = await db.query(
      `select a.balance from loyalty_account a join "user" u on u.id = a."customerId" where u.email = $1`,
      [email],
    );
    return (result.rows[0]?.balance as number | undefined) ?? 0;
  });
}

/** Rândurile de audit ale ajustărilor de puncte, ca text (pentru verificarea «fără date personale»). */
export async function readE2eLoyaltyAudit(action: string): Promise<string[]> {
  return withClient(async (db) => {
    const result = await db.query(
      `select concat(coalesce(before::text, ''), coalesce(after::text, '')) as dump from audit_log where action = $1`,
      [action],
    );
    return result.rows.map((row: { dump: string }) => row.dump);
  });
}

/** Identificatorul unui cont de test (pentru adresa fișei de puncte). */
export async function readE2eUserId(email: string): Promise<string> {
  return withClient(async (db) => {
    const result = await db.query(`select id from "user" where email = $1`, [email]);
    return result.rows[0]?.id as string;
  });
}

// ------------------------------------------------------------------------------------------- vouchere cadou (Faza 15c)

export interface E2eVoucherRow {
  id: string;
  status: string;
  balanceMinor: number;
}

/** Ultimul voucher trimis pe adresa dată (fără cod), sau `null` cât jobul nu l-a creat. */
export async function readE2eVoucherByRecipient(email: string): Promise<E2eVoucherRow | null> {
  return withClient(async (db) => {
    const found = await db.query(
      `select id, status, "balanceMinor" from voucher where lower("issuedToEmail") = lower($1)
       order by "createdAt" desc, id limit 1`,
      [email],
    );
    return (found.rows[0] as E2eVoucherRow | undefined) ?? null;
  });
}

/**
 * Voucherele unui spec: cele trimise pe adresele lui, cumpărate sau folosite de comenzile lui. Se citesc ÎNAINTE de
 * `removeE2eOrders({ tag })` (legătura cu comenzile dispare odată cu ele) și se șterg după (comanda le referă cu RESTRICT).
 */
export async function collectE2eVoucherIds(options: { tag: string }): Promise<string[]> {
  const pattern = orderEmailLike(options.tag);
  return withClient(async (db) => {
    const found = await db.query(
      `select v.id from voucher v
       where v."issuedToEmail" like $1
          or v."purchasedOrderId" in (select id from customer_order where email like $1)
          or v.id in (select "voucherId" from customer_order where email like $1 and "voucherId" is not null)`,
      [pattern],
    );
    return found.rows.map((row) => (row as { id: string }).id);
  });
}

/** Voucherele date (registrul pleacă în cascadă), cu emailurile lor din coadă. */
export async function removeE2eVouchers(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await withClient(async (db) => {
    await db.query(`delete from email_dispatch where data->>'voucherId' = any($1::text[])`, [ids]);
    await db.query(`delete from voucher where id = any($1::text[])`, [ids]);
  });
}

/** Produsul de sistem «Voucher cadou» creat din admin de test (comenzile și coșurile care îl folosesc se șterg înainte). */
export async function removeE2eVoucherProduct(): Promise<void> {
  await withClient(async (db) => {
    await db.query(`delete from product where "isGiftVoucher" = true`);
  });
}

/** Golește coșul unui cont de test (linia cu voucherul cadou nu e printre variantele urmărite de `removeE2eCarts`). */
export async function removeE2eUserCart(email: string): Promise<void> {
  await withClient(async (db) => {
    await db.query(`delete from cart where "userId" in (select id from "user" where email = $1)`, [
      email,
    ]);
  });
}

/** Curățarea globală (doar `global-setup` și `global-teardown`): resturile unei rulări întrerupte. */
export async function removeAllE2eVouchers(): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `delete from voucher v where not exists (select 1 from customer_order o where o."voucherId" = v.id)`,
    );
  });
  await removeE2eVoucherProduct();
}

/** Tabelele conținutului (Faza 16a), în ordinea în care se inserează (părinții întâi). */
const CMS_TABLES = ["page", "page_media", "menu", "menu_item"] as const;
export type E2eCmsSnapshot = Record<(typeof CMS_TABLES)[number], string>;

async function deleteCms(db: { query: (sql: string) => Promise<unknown> }): Promise<void> {
  for (const table of [...CMS_TABLES].reverse()) await db.query(`delete from ${table}`);
}

/** Starea conținutului (pagini, imaginile lor, meniuri), ca un fișier care o modifică s-o poată readuce exact. */
export async function snapshotE2eCms(): Promise<E2eCmsSnapshot> {
  return withClient(async (db) => {
    const snapshot = {} as E2eCmsSnapshot;
    for (const table of CMS_TABLES) {
      const result = await db.query(
        `select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text as rows from ${table} t`,
      );
      snapshot[table] = result.rows[0]?.rows as string;
    }
    return snapshot;
  });
}

/**
 * O pagină deja publicată (ciorna = varianta publicată), cu blocurile date; cu `placement`, pe pagina magazinului
 * (lucrări, contact). Se șterge odată cu `restoreE2eCms`; cine o cheamă invalidează apoi cache-ul serverului.
 */
export async function seedE2ePage(page: {
  slug: string;
  title: string;
  blocks: readonly unknown[];
  placement?: "works" | "contact";
}): Promise<{ id: string }> {
  const id = `e2e${randomBytes(9).toString("hex")}`;
  await withClient(async (db) => {
    await db.query(
      `insert into page (id, slug, title, "draftContent", status, "publishedContent", "publishedTitle", "publishedSlug",
         "publishedNoindex", "publishedAt", placement, "publishedPlacement", "updatedAt")
       values ($1, $2, $3, $4::jsonb, 'published', $4::jsonb, $3, $2, false, now(), $5, $5, now())`,
      [id, page.slug, page.title, JSON.stringify(page.blocks), page.placement ?? null],
    );
  });
  return { id };
}

/** Readuce conținutul la starea salvată (într-o tranzacție); cine îl cheamă invalidează apoi cache-ul serverului. */
export async function restoreE2eCms(snapshot: E2eCmsSnapshot): Promise<void> {
  await withClient(async (db) => {
    await db.query("BEGIN");
    try {
      await deleteCms(db);
      for (const table of CMS_TABLES) {
        await db.query(
          `insert into ${table} select * from jsonb_populate_recordset(null::${table}, $1::jsonb)`,
          [snapshot[table]],
        );
      }
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  });
}

/**
 * Tot ce schimbă editorul magazinului în afara meniurilor: textele, ciorna, variantele publicate, temei și sloganul.
 * Cine o cheamă invalidează apoi cache-ul serverului.
 */
export async function resetE2eStoreContent(): Promise<void> {
  await withClient(async (db) => {
    await db.query(`delete from store_content`);
    await db.query(`delete from content_revision where scope = 'store'`);
    await db.query(
      `delete from setting where key in ('themeContent.values', 'general.storeTagline')`,
    );
  });
  await withRedis((redis) => redis.del("ecom:settings:v1"));
}

/** Curățarea globală (doar `global-setup`, înaintea seed-ului): fiecare rulare pornește de la conținutul pus de seed. */
export async function removeAllE2eCms(): Promise<void> {
  await withClient((db) => deleteCms(db));
}

/**
 * Produse active, negestionate și în stoc (slug `e2e-ales-<tag>-N`, SKU `E2E-ALES-<TAG>-N`), pentru blocul «Produse» cu
 * produse alese manual. Se șterg cu `removeE2eProducts`. Întoarce adresele și titlurile, în ordinea creării.
 */
export async function seedE2eChosenProducts(
  tag: string,
  count: number,
): Promise<{ slug: string; title: string }[]> {
  const products: { slug: string; title: string }[] = [];
  await withClient(async (db) => {
    for (let n = 1; n <= count; n++) {
      const slug = `e2e-ales-${tag}-${n}`;
      const title = `Ales ${tag} număr ${n}`;
      trackedProducts.add(slug);
      products.push({ slug, title });
      const product = await db.query(
        `insert into product (id, slug, title, status, "manageStock", "stockStatus", "publishedAt", "updatedAt")
         values (gen_random_uuid()::text, $1, $2, 'active', false, 'instock', now(), now()) returning id`,
        [slug, title],
      );
      await db.query(
        `insert into product_variant (id, "productId", sku, price, "costPrice", "costPriceDate", "isDefault", "updatedAt")
         values (gen_random_uuid()::text, $1, $2, 12345, $3, now(), true, now())`,
        [product.rows[0]?.id as string, `E2E-ALES-${tag}-${n}`.toUpperCase(), E2E_COST_SENTINEL],
      );
    }
  });
  return products;
}

/** Starea unui produs de probă, scrisă direct în bază; cine o cheamă invalidează apoi cache-ul catalogului. */
export async function setE2eProductStatus(slug: string, status: "draft" | "active"): Promise<void> {
  await withClient(async (db) => {
    await db.query(`update product set status = $2, "updatedAt" = now() where slug = $1`, [
      slug,
      status,
    ]);
  });
}

/** Blocurile salvate ale unui fișier de teste (nume care conțin eticheta lui). */
export async function removeE2eBlockPresets(tag: string): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `delete from block_preset where name like 'e2e-%' and position($1 in name) > 0`,
      [tag],
    );
  });
}

/** Un bloc salvat scris direct în baza de TEST (capturile fazei), cu legăturile lui media. */
export async function insertE2eBlockPreset(
  name: string,
  type: string,
  data: unknown,
  mediaIds: readonly string[] = [],
): Promise<void> {
  await withClient(async (db) => {
    const row = await db.query(
      `insert into block_preset (id, name, type, data, "updatedAt")
       values (gen_random_uuid()::text, $1, $2, $3::jsonb, now()) returning id`,
      [name, type, JSON.stringify(data)],
    );
    for (const mediaId of mediaIds) {
      await db.query(`insert into block_preset_media ("presetId", "mediaId") values ($1, $2)`, [
        row.rows[0]?.id as string,
        mediaId,
      ]);
    }
  });
}

/** Datele de probă ale Fazei 16c (colecții, bannere, blog, întrebări, mesaje): doar cele cu eticheta fișierului. */
export async function removeE2e16c(tag: string): Promise<void> {
  const like = `%${tag}%`;
  await withClient(async (db) => {
    await db.query(`delete from collection where slug like $1`, [like]);
    await db.query(`delete from banner where name like $1`, [like]);
    await db.query(`delete from blog_post where title like $1`, [like]);
    await db.query(`delete from blog_category where name like $1`, [like]);
    await db.query(`delete from faq where question like $1`, [like]);
    await db.query(`delete from faq_category where name like $1`, [like]);
    await db.query(
      `delete from email_dispatch d using contact_message m
       where d.template = 'internal.contact_message' and d."eventKey" = 'contact:' || m.id and m.email like $1`,
      [like],
    );
    await db.query(`delete from contact_message where email like $1`, [like]);
  });
}

/** Mesajele de contact ale fișierului (după eticheta din adresă): adresa și starea, în ordinea adreselor. */
export async function readE2eContactMessages(
  tag: string,
): Promise<{ email: string; status: string }[]> {
  return withClient(async (db) => {
    const result = await db.query(
      `select email, status from contact_message where email like $1 order by email`,
      [`%${tag}%`],
    );
    return result.rows as { email: string; status: string }[];
  });
}

/**
 * Datele capturilor Fazei 16c: o colecție cu produse, un anunț și un banner de campanie active, un banner programat, un
 * blog cu categorie și articole, întrebări pe categorii și mesaje de contact. Toate momentele sunt relative la acum.
 * Se șterg cu `removeE2e16c(tag)`.
 */
export async function seedE2e16cCaptures(
  tag: string,
  mediaId: string,
  productIds: readonly string[],
): Promise<{
  collectionId: string;
  bannerId: string;
  postId: string;
  postSlug: string;
  faqId: string;
  messageId: string;
}> {
  const ids = {
    collectionId: `captcol${tag}`,
    bannerId: `captban${tag}`,
    postId: `captpost${tag}`,
    postSlug: `intretinerea-piscinei-${tag}`,
    faqId: `captfaq${tag}0`,
    messageId: `captmsg${tag}0`,
  };
  await withClient(async (db) => {
    await db.query(
      `insert into collection (id, slug, name, description, type, "updatedAt")
       values ($1, $2, 'Pregătirea sezonului', 'Tot ce trebuie înainte de prima baie.', 'manual', now())`,
      [ids.collectionId, `pregatirea-sezonului-${tag}`],
    );
    for (const [position, productId] of productIds.entries()) {
      await db.query(
        `insert into collection_product ("collectionId", "productId", position) values ($1, $2, $3)`,
        [ids.collectionId, productId, position],
      );
    }
    const banners: [
      string,
      string,
      string,
      string | null,
      string,
      string | null,
      number,
      number,
    ][] = [
      [
        `captann${tag}`,
        `Anunț transport ${tag}`,
        "announcement",
        null,
        "Transport gratuit pentru comenzile de sezon",
        null,
        -60,
        10_000,
      ],
      [
        ids.bannerId,
        `Campanie vară ${tag}`,
        "home-top",
        "Pregătește piscina pentru vară",
        "Pompe, filtre și acoperiri verificate, într-un singur loc.",
        mediaId,
        -60,
        10_000,
      ],
      [
        `captplan${tag}`,
        `Campanie de toamnă cu un nume lung ${tag}`,
        "category-top",
        "Acoperiri de iarnă",
        "Din toamnă.",
        null,
        20_000,
        40_000,
      ],
    ];
    for (const [id, name, placement, title, body, image, from, to] of banners) {
      await db.query(
        `insert into banner (id, name, placement, title, text, "imageMediaId", "imageAlt", href, "startsAt", "endsAt", priority, "updatedAt")
         values ($1, $2, $3, $4, $5, $6, $7, '/magazin', now() + ($8 || ' minutes')::interval, now() + ($9 || ' minutes')::interval, 900, now())`,
        [
          id,
          name,
          placement,
          title,
          body,
          image,
          image ? "Piscină exterioară" : null,
          String(from),
          String(to),
        ],
      );
      if (image) {
        await db.query(`insert into banner_media ("bannerId", "mediaId") values ($1, $2)`, [
          id,
          image,
        ]);
      }
    }
    await db.query(
      `insert into blog_category (id, slug, name, "updatedAt") values ($1, $2, $3, now())`,
      [`captcat${tag}`, `intretinere-${tag}`, `Întreținere ${tag}`],
    );
    const body = `<h2>Înainte de sezon</h2><p>Verifică filtrul, pompa și chimia apei. Un filtru curat scurtează timpul de pornire.</p><ul><li>Spală nisipul filtrului.</li><li>Măsoară pH-ul.</li></ul><p><img data-media-id="${mediaId}" alt="Piscină exterioară"></p>`;
    const posts: [string, string, string, string, string | null, string | null][] = [
      [
        ids.postId,
        ids.postSlug,
        `Întreținerea piscinei la început de sezon ${tag}`,
        "published",
        mediaId,
        body,
      ],
      [
        `captpost2${tag}`,
        `chimia-apei-${tag}`,
        `Chimia apei pe scurt ${tag}`,
        "published",
        null,
        "<p>pH între 7,2 și 7,6.</p>",
      ],
      [
        `captpost3${tag}`,
        `iernare-${tag}`,
        `Iernarea piscinei ${tag}`,
        "scheduled",
        null,
        "<p>Din toamnă.</p>",
      ],
    ];
    for (const [id, slug, title, status, cover, content] of posts) {
      await db.query(
        `insert into blog_post (id, slug, title, excerpt, content, "coverMediaId", "coverAlt", "categoryId", "authorName", status, "publishAt", "publishedAt", "updatedAt")
         values ($1, $2, $3, 'Ce verifici și în ce ordine, ca apa să fie limpede din prima săptămână.', $4, $5, $6, $7, 'Echipa magazinului', $8,
           case when $8 = 'scheduled' then now() + interval '30 days' end,
           case when $8 = 'published' then now() - interval '2 days' end, now())`,
        [
          id,
          slug,
          title,
          content,
          cover,
          cover ? "Piscină exterioară" : null,
          `captcat${tag}`,
          status,
        ],
      );
      if (cover) {
        await db.query(`insert into blog_post_media ("postId", "mediaId") values ($1, $2)`, [
          id,
          cover,
        ]);
      }
    }
    await db.query(`insert into faq_category (id, name, "updatedAt") values ($1, $2, now())`, [
      `captfcat${tag}`,
      `Livrare ${tag}`,
    ]);
    const faqs: [string, string | null, string, string, string][] = [
      [
        ids.faqId,
        `captfcat${tag}`,
        `Cât durează livrarea unei pompe de căldură voluminoase? ${tag}`,
        "<p>De obicei două până la patru zile lucrătoare.</p>",
        "published",
      ],
      [
        `captfaq${tag}1`,
        `captfcat${tag}`,
        `Livrați în easybox? ${tag}`,
        "<p>Doar coletele mici.</p>",
        "draft",
      ],
      [
        `captfaq${tag}2`,
        null,
        `Cum returnez un produs? ${tag}`,
        "<p>Din contul tău, la «Retururi».</p>",
        "published",
      ],
    ];
    for (const [position, [id, category, question, answer, status]] of faqs.entries()) {
      await db.query(
        `insert into faq (id, "categoryId", question, answer, position, status, "updatedAt") values ($1, $2, $3, $4, $5, $6, now())`,
        [id, category, question, answer, position, status],
      );
    }
    const messages: [string, string, string, string | null, string][] = [
      [
        ids.messageId,
        "Ioana Marinescu-Dumitrache",
        `ioana.marinescu-${tag}@example.test`,
        "Pompă de căldură pentru o piscină de 40 mc",
        "new",
      ],
      [`captmsg${tag}1`, "Andrei Pop", `andrei-${tag}@example.test`, null, "new"],
      [
        `captmsg${tag}2`,
        "Maria Ene",
        `maria-${tag}@example.test`,
        "Întrebare despre liner",
        "read",
      ],
    ];
    for (const [index, [id, name, email, subject, status]] of messages.entries()) {
      await db.query(
        `insert into contact_message (id, name, email, phone, subject, message, "consentAt", "consentTextVersion", status, "createdAt")
         values ($1, $2, $3, $4, $5, $6, now(), 'captura', $7, now() - ($8 || ' hours')::interval)`,
        [
          id,
          name,
          email,
          index === 0 ? "0722 000 000" : null,
          subject,
          "Bună ziua,\nam o piscină de aproximativ 40 mc și aș vrea o pompă de căldură potrivită. Se poate monta lângă filtru?\nMulțumesc.",
          status,
          String(index * 20),
        ],
      );
    }
  });
  return ids;
}

/**
 * Golește versiunile paginilor legale din baza de TEST: o versiune publicată nu se poate șterge, iar golirea întregii
 * tabele nu pornește triggerul de rând (decizia utilizatorului, 2026-12-03). Garda verifică numele REAL al bazei.
 * Singurul alt loc cu voie e suportul testelor de integrare (testul de arhitectură `legal-versions`).
 */
export async function removeE2eLegalVersions(): Promise<void> {
  await withClient(async (db) => {
    const current = await db.query("select current_database() as name");
    const name = (current.rows[0]?.name as string | undefined) ?? "";
    if (!isTestDatabaseName(name)) {
      throw new Error(`REFUZ să golesc versiunile paginilor legale pe baza «${name}»`);
    }
    await db.query('TRUNCATE TABLE "legal_document_version"');
  });
}

/**
 * O ofertă de plată ACTIVĂ scrisă direct în baza de test, cu un preț înghețat care nu mai e cel din catalog (la plată e
 * «învechită»). Scrisă fără ecranele de admin, ca serviciul de oferte al serverului să fie creat de pagina clientului. Se
 * șterge odată cu comenzile fișierului (`removeE2eOrders({ tag })`, după email).
 */
export async function seedE2eStaleOffer(
  tag: string,
  product: E2eCartProduct,
): Promise<{ token: string }> {
  const token = randomBytes(32).toString("base64url");
  const id = `e2eoferta${randomBytes(8).toString("hex")}`;
  const shipping = {
    fullName: "Ion Popescu",
    phone: "+40722123456",
    countyCode: 1,
    localityCode: 1026,
    countyName: "Alba",
    localityName: "Alba Iulia",
    street: "Str. Exemplu 1",
    postalCode: "510005",
    country: "RO",
  };
  await withClient(async (db) => {
    await db.query(
      `insert into order_offer (id, number, "tokenHash", "expiresAt", "creatorId", "creatorLabel", email, phone, shipping,
         "shippingOfferCode", "shippingKind", "subtotalMinor", "shippingMinor", "taxMinor", "totalMinor", "taxRateBps", "updatedAt")
       values ($1, $2, $3, $4, 'e2e', 'E2E', $5, '+40722123456', $6, 'demo:courier', 'courier', 100, 2500, 451, 2600, 2100, now())`,
      [
        id,
        `OF-E2E-${randomBytes(4).toString("hex")}`,
        createHash("sha256").update(token).digest("hex"),
        new Date(Date.now() + 3 * 86_400_000),
        `oferta-${tag}${E2E_ORDER_EMAIL_DOMAIN}`,
        JSON.stringify(shipping),
      ],
    );
    await db.query(
      `insert into order_offer_line (id, "offerId", "variantId", sku, title, quantity, "unitSymbol", "unitPriceMinor",
         "lineTotalMinor", "vatMinor", state, position)
       values ($1, $2, $3, $4, $5, 10000, 'buc', 100, 100, 17, 'in_stock', 0)`,
      [`${id}l`, id, product.variantId, product.sku, product.title],
    );
  });
  return { token };
}

/** Capturi (Faza 16d): locurile «[de completat: …]» ale ciornei unui tip, înlocuite cu un text de probă, ca pagina să se poată publica. */
export async function fillE2eLegalDraft(kind: string, sample: string): Promise<void> {
  await withClient(async (db) => {
    const result = await db.query(
      `update legal_document_version v
         set "contentHtml" = regexp_replace(v."contentHtml", '[[]de completat[^]]*[]]', $2, 'g'),
             title = regexp_replace(v.title, '[[]de completat[^]]*[]]', $2, 'g'), "updatedAt" = now()
       from legal_document d
       where d.id = v."documentId" and d.kind = $1 and v.status = 'draft'`,
      [kind, sample],
    );
    if (result.rowCount !== 1) throw new Error(`nu există exact o ciornă «${kind}»`);
  });
}

/** Capturi: pornește sau oprește tema întunecată a vitrinei; întoarce valoarea dinainte. */
export async function setE2eStorefrontDarkMode(enabled: boolean): Promise<boolean> {
  const before = await withClient(async (db) => {
    const found = await db.query(`select "darkMode" from branding where id = 'default'`);
    if (found.rowCount !== 1) throw new Error("rândul Branding lipsește din baza de test");
    await db.query(`update branding set "darkMode" = $1 where id = 'default'`, [enabled]);
    return found.rows[0]?.darkMode === true;
  });
  await withRedis((redis) => redis.del("ecom:branding:v1"));
  return before;
}

/** Cheile rolurilor unui cont (după email). */
export async function readE2eRoleKeys(email: string): Promise<string[]> {
  return withClient(async (db) => {
    const result = await db.query(
      `select r.key from user_role ur join role r on r.id = ur."roleId" join "user" u on u.id = ur."userId"
       where u.email = $1 order by r.key`,
      [email],
    );
    return result.rows.map((row) => (row as { key: string }).key);
  });
}

/** Mută în trecut termenul invitației unui email (și crearea, pe care constrângerea o cere înaintea termenului). */
export async function expireE2eInvitation(email: string): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `update admin_invitation set "createdAt" = now() - interval '2 hours', "expiresAt" = now() - interval '1 hour'
       where "emailNormalized" = $1 and "acceptedAt" is null`,
      [email],
    );
  });
}

/** Șterge rolurile personalizate create prin interfață de testul care are `tag` în numele lor. */
export async function removeE2eCustomRoles(tag: string): Promise<void> {
  if (tag.length < 6) throw new Error("eticheta rolurilor de test e prea scurtă");
  await withClient(async (db) => {
    const mine = `select id from role where "isSystem" = false and position($1 in name) > 0`;
    await db.query(`delete from user_role where "roleId" in (${mine})`, [tag]);
    await db.query(`delete from role_permission where "roleId" in (${mine})`, [tag]);
    await db.query(`delete from role where "isSystem" = false and position($1 in name) > 0`, [tag]);
  });
}

// ---------------------------------------------------------------- cupoane (Faza 17a)

export interface E2eDiscount {
  id: string;
  code: string;
}

/** Un cupon pus direct în baza de test; numele poartă tag-ul fișierului, ca să fie șters doar de el. */
export async function seedE2eDiscount(
  tag: string,
  key: string,
  data: {
    type?: "percent" | "fixed" | "free_shipping";
    percentBps?: number;
    amountMinor?: number;
    usageLimit?: number;
    notForDiscountedGroups?: boolean;
    /** Zile față de acum; negativ = încheiat. */
    endsInDays?: number;
  } = {},
): Promise<E2eDiscount> {
  assertE2eTag(tag);
  const code = `E2E${key}${tag}`.toUpperCase();
  const type = data.type ?? "percent";
  return withClient(async (db) => {
    const row = await db.query(
      `insert into discount (id, code, name, type, "percentBps", "amountMinor", "usageLimit", "notForDiscountedGroups", "endsAt")
       values (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, $7,
         case when $8::int is null then null else (now() at time zone 'utc') + ($8::int * interval '1 day') end)
       returning id`,
      [
        code,
        `E2E cupon ${key} ${tag}`,
        type,
        type === "percent" ? (data.percentBps ?? 1000) : null,
        type === "fixed" ? (data.amountMinor ?? 1000) : null,
        data.usageLimit ?? null,
        data.notForDiscountedGroups ?? false,
        data.endsInDays ?? null,
      ],
    );
    return { id: row.rows[0]?.id as string, code };
  });
}

/**
 * Șterge cupoanele unui fișier (după tag), inclusiv cele create din interfață cu tag-ul în nume. Se apelează DUPĂ
 * `removeE2eOrders`: utilizările pleacă odată cu comenzile, iar un cupon folosit nu se poate șterge.
 */
export async function removeE2eDiscounts(options: { tag: string }): Promise<number> {
  assertE2eTag(options.tag);
  return deleteE2eDiscounts(`%${options.tag}%`);
}

/** Curățarea GLOBALĂ a cupoanelor de test: doar pentru `global-setup` și `global-teardown`, după comenzi. */
export async function removeAllE2eDiscounts(): Promise<number> {
  return deleteE2eDiscounts("E2E %");
}

function deleteE2eDiscounts(namePattern: string): Promise<number> {
  return withClient(async (db) => {
    const result = await db.query(
      `delete from discount d where d.name like $1
         and not exists (select 1 from discount_usage u where u."discountId" = d.id)`,
      [namePattern],
    );
    return result.rowCount ?? 0;
  });
}

export async function readE2eDiscountUsage(
  orderNumber: string,
): Promise<{ status: string; discountMinor: number; shippingDiscountMinor: number } | null> {
  return withClient(async (db) => {
    const row = await db.query(
      `select u.status, u."discountMinor", u."shippingDiscountMinor" from discount_usage u
       join customer_order o on o.id = u."orderId" where o.number = $1`,
      [orderNumber],
    );
    return (row.rows[0] as never) ?? null;
  });
}

/** O comandă plasată din interfață devine plătită și livrată, legată de contul dat, ca să se poată cere returul. */
export async function deliverE2eOrder(orderNumber: string, customerEmail: string): Promise<string> {
  return withClient(async (db) => {
    const user = await db.query(`select id from "user" where email = $1`, [customerEmail]);
    const order = await db.query(
      `update customer_order set "customerId" = $2, status = 'confirmed', "paymentStatus" = 'paid',
         "fulfillmentStatus" = 'delivered', "updatedAt" = now() where number = $1 returning id`,
      [orderNumber, user.rows[0]?.id as string],
    );
    const orderId = order.rows[0]?.id as string;
    await db.query(
      `update payment set status = 'paid', "capturedAt" = now(), "capturedAmountMinor" = "amountMinor",
         "capturedCurrency" = 'RON', "updatedAt" = now() where "orderId" = $1`,
      [orderId],
    );
    await db.query(
      `insert into order_event (id, "orderId", type, message, "createdAt")
       values (gen_random_uuid()::text, $1, 'order.delivered', 'Livrată', now() - interval '1 day')`,
      [orderId],
    );
    return orderId;
  });
}

// ----------------------------------------------------------------------------------------------------- recenzii (Faza 17b)

type PgClient = Parameters<Parameters<typeof withClient>[0]>[0];

/** Recenziile, cererile și dezabonările clienților dați (ținute cu RESTRICT de contul clientului), înaintea contului. */
async function deleteE2eReviewsOf(
  db: PgClient,
  usersSql: string,
  params: unknown[],
): Promise<void> {
  await db.query(`delete from review where "customerId" in (${usersSql})`, params);
  await db.query(`delete from review_request where "customerId" in (${usersSql})`, params);
  await db.query(`delete from review_request_opt_out where "customerId" in (${usersSql})`, params);
}

export interface E2eReviewRow {
  id: string;
  status: string;
  rating: number;
  isVerified: boolean;
  rejectionReason: string | null;
  reply: string | null;
  body: string;
  displayName: string;
}

/** Recenzia unui client (după emailul contului) pe un produs (după adresă), așa cum e în bază. */
export async function readE2eReview(
  customerEmail: string,
  productSlug: string,
): Promise<E2eReviewRow | null> {
  return withClient(async (db) => {
    const row = await db.query(
      `select r.id, r.status, r.rating, r."isVerified", r."rejectionReason", r.reply, r.body, r."displayName"
         from review r join "user" u on u.id = r."customerId" join product p on p.id = r."productId"
        where u.email = $1 and p.slug = $2`,
      [customerEmail, productSlug],
    );
    return (row.rows[0] as E2eReviewRow | undefined) ?? null;
  });
}

/** Sumarul recenziilor aprobate ale unui produs, din bază (numărătoare și suma stelelor). */
export async function readE2eReviewSummary(
  productSlug: string,
): Promise<{ count: number; sum: number }> {
  return withClient(async (db) => {
    const row = await db.query(
      `select s."approvedCount" as count, s."ratingSum" as sum from product_review_summary s join product p on p.id = s."productId" where p.slug = $1`,
      [productSlug],
    );
    return { count: Number(row.rows[0]?.count ?? 0), sum: Number(row.rows[0]?.sum ?? 0) };
  });
}

/** O cerere de recenzie pentru o comandă (ca și cum jobul ar fi pus-o în coadă) și identificatorul ei, pentru jetonul de dezabonare. */
export async function seedE2eReviewRequest(
  orderNumber: string,
  customerEmail: string,
): Promise<string> {
  return withClient(async (db) => {
    const order = await db.query(`select id from customer_order where number = $1`, [orderNumber]);
    const user = await db.query(`select id from "user" where email = $1`, [customerEmail]);
    const request = await db.query(
      `insert into review_request (id, "orderId", "customerId", status) values (gen_random_uuid()::text, $1, $2, 'queued') returning id`,
      [order.rows[0]?.id, user.rows[0]?.id],
    );
    return request.rows[0]?.id as string;
  });
}

export async function isE2eReviewOptedOut(customerEmail: string): Promise<boolean> {
  return withClient(async (db) => {
    const row = await db.query(
      `select 1 from review_request_opt_out o join "user" u on u.id = o."customerId" where u.email = $1`,
      [customerEmail],
    );
    return (row.rowCount ?? 0) > 0;
  });
}

/** Șterge recenziile unor produse de test (după adresă), ca să nu rămână în vitrină după spec. */
export async function removeE2eReviewsOfProducts(slugs: readonly string[]): Promise<void> {
  await withClient(async (db) => {
    await db.query(
      `delete from review where "productId" in (select id from product where slug = any($1::text[]))`,
      [slugs],
    );
  });
}

/** O recenzie scrisă direct în bază (pentru capturi): starea, insigna și răspunsul se aleg de test; moderatorul e un id de probă. */
export async function seedE2eReview(input: {
  productSlug: string;
  customerEmail: string;
  rating: number;
  title?: string;
  body: string;
  status?: "pending" | "approved" | "rejected";
  verified?: boolean;
  reply?: string;
  displayName?: string;
  rejectionReason?: string;
}): Promise<string> {
  const status = input.status ?? "approved";
  return withClient(async (db) => {
    const row = await db.query(
      `insert into review (id, "productId", "customerId", rating, title, body, "displayName", status, "rejectionReason", "isVerified",
         "moderatedAt", "moderatedById", reply, "repliedAt", "repliedById", "updatedAt")
       select gen_random_uuid()::text, p.id, u.id, $3, $4, $5, $6, $7, $8, $9,
         case when $7 = 'pending' then null else now() end, case when $7 = 'pending' then null else 'e2e-moderator' end,
         $10, case when $10::text is null then null else now() end, case when $10::text is null then null else 'e2e-moderator' end, now()
       from product p, "user" u where p.slug = $1 and u.email = $2
       returning id`,
      [
        input.productSlug,
        input.customerEmail,
        input.rating,
        input.title ?? null,
        input.body,
        input.displayName ?? "Maria P.",
        status,
        status === "rejected" ? (input.rejectionReason ?? "spam") : null,
        input.verified ?? false,
        input.reply ?? null,
      ],
    );
    const id = row.rows[0]?.id as string | undefined;
    if (!id) throw new Error("Recenzia de probă nu s-a creat (produs sau client inexistent)");
    if (status === "approved") {
      await db.query(
        `insert into product_review_summary ("productId", "updatedAt")
           select "productId", now() from review where id = $1 on conflict ("productId") do nothing`,
        [id],
      );
      await db.query(
        `update product_review_summary s set
           "approvedCount" = c.n, "ratingSum" = c.sum,
           count1 = c.c1, count2 = c.c2, count3 = c.c3, count4 = c.c4, count5 = c.c5, "updatedAt" = now()
         from (select r."productId", count(*)::int n, coalesce(sum(r.rating),0)::int sum,
                 count(*) filter (where rating=1)::int c1, count(*) filter (where rating=2)::int c2,
                 count(*) filter (where rating=3)::int c3, count(*) filter (where rating=4)::int c4,
                 count(*) filter (where rating=5)::int c5
               from review r where r."productId" = (select "productId" from review where id = $1) and r.status = 'approved'
               group by r."productId") c
         where s."productId" = c."productId"`,
        [id],
      );
    }
    return id;
  });
}

// ------------------------------------------------------------------------------------------------ newsletter și coș abandonat (17c)

/** Emailurile abonaților de test: `<cheie>-<tag>@e2e-newsletter.test`, ca să se poată curăța pe tag, fără să atingă altceva. */
export const E2E_NEWSLETTER_DOMAIN = "@e2e-newsletter.test";
export const e2eNewsletterEmail = (key: string, tag: string): string => {
  assertE2eTag(tag);
  return `${key}-${tag}${E2E_NEWSLETTER_DOMAIN}`;
};

export interface E2eSubscriber {
  id: string;
  status: string;
  source: string;
  userId: string | null;
  hasCoupon: boolean;
  confirmedAt: Date | null;
}

/** Abonatul cu adresa dată (direct din baza de test), cu faptul că are sau nu cupon de bun venit. */
export async function readE2eSubscriber(email: string): Promise<E2eSubscriber | null> {
  return withClient(async (db) => {
    const row = await db.query(
      `select s.id, s.status, s.source, s."userId", s."confirmedAt",
              exists (select 1 from newsletter_welcome_coupon w where w."subscriberId" = s.id) as "hasCoupon"
         from newsletter_subscriber s where s.email = $1`,
      [email.toLowerCase()],
    );
    return (row.rows[0] as E2eSubscriber | undefined) ?? null;
  });
}

/** Un abonat în starea dată, scris direct (pentru scenariile care nu trec prin înscriere). */
export async function seedE2eSubscriber(
  email: string,
  status: "pending" | "confirmed" | "unsubscribed",
): Promise<{ id: string }> {
  return withClient(async (db) => {
    const row = await db.query(
      `insert into newsletter_subscriber (id, email, status, source, "consentText", "consentAt", "confirmedAt", "unsubscribedAt", "updatedAt")
       values ('e2e_' || substr(md5(random()::text), 1, 20), $1, $2, 'footer', 'Text de probă', now(),
               case when $2 = 'confirmed' then now() end, case when $2 = 'unsubscribed' then now() end, now())
       returning id`,
      [email.toLowerCase(), status],
    );
    return { id: row.rows[0].id as string };
  });
}

/**
 * Acordul de marketing al unui client, scris ca în aplicație (preferința din cont + abonat confirmat, legat de cont), direct în
 * baza de test, ca specurile coșului abandonat să nu depindă de interfața contului pentru fiecare client.
 */
export async function seedE2eMarketingConsent(email: string): Promise<void> {
  await withClient(async (db) => {
    const user = await db.query(`select id from "user" where email = $1`, [email]);
    const userId = user.rows[0]?.id as string | undefined;
    if (!userId) throw new Error(`Clientul de test ${email} nu există`);
    const text = "Text de probă pentru acord";
    await db.query(
      `insert into customer_preference ("userId", "marketingOptIn", "marketingDecisionAt", "marketingDecisionText", "updatedAt")
       values ($1, true, now() - interval '10 days', $2, now())
       on conflict ("userId") do update set "marketingOptIn" = true, "marketingDecisionAt" = now() - interval '10 days',
         "marketingDecisionText" = $2, "updatedAt" = now()`,
      [userId, text],
    );
    await db.query(
      `insert into newsletter_subscriber (id, email, status, source, "userId", "consentText", "consentAt", "confirmedAt", "updatedAt")
       values ('e2e_' || substr(md5(random()::text), 1, 20), $1, 'confirmed', 'account', $2, $3, now() - interval '10 days',
               now() - interval '10 days', now())
       on conflict ("userId") do update set status = 'confirmed', "unsubscribedAt" = null`,
      [email.toLowerCase(), userId, text],
    );
  });
}

/**
 * Un coș al clientului cu produsul dat, nemodificat de `idleMinutes` minute (updatedAt se pune explicit). Coșul se șterge odată cu
 * produsul (`removeE2eCarts`) sau cu clientul.
 */
export async function seedE2eAbandonedCart(input: {
  email: string;
  variantSku: string;
  idleMinutes: number;
}): Promise<{ cartId: string }> {
  return withClient(async (db) => {
    const user = await db.query(`select id from "user" where email = $1`, [input.email]);
    const userId = user.rows[0]?.id as string | undefined;
    if (!userId) throw new Error(`Clientul de test ${input.email} nu există`);
    const variant = await db.query(`select id from product_variant where sku = $1`, [
      input.variantSku,
    ]);
    const variantId = variant.rows[0]?.id as string | undefined;
    if (!variantId) throw new Error(`Varianta ${input.variantSku} nu există`);
    await db.query(`delete from cart where "userId" = $1`, [userId]);
    const cart = await db.query(
      `insert into cart (id, "userId", "expiresAt", "createdAt", "updatedAt")
       values ('e2e_' || substr(md5(random()::text), 1, 20), $1, now() + interval '30 days', now(), now() - ($2 || ' minutes')::interval)
       returning id`,
      [userId, String(input.idleMinutes)],
    );
    const cartId = cart.rows[0].id as string;
    await db.query(
      `insert into cart_item (id, "cartId", "variantId", quantity, "createdAt", "updatedAt")
       values ('e2e_' || substr(md5(random()::text), 1, 20), $1, $2, 10000, now(), now())`,
      [cartId, variantId],
    );
    // inserarea liniei nu atinge coșul, dar o fixăm oricum după ea
    await db.query(
      `update cart set "updatedAt" = now() - ($2 || ' minutes')::interval where id = $1`,
      [cartId, String(input.idleMinutes)],
    );
    trackedCartVariants.add(variantId);
    return { cartId };
  });
}

export interface E2eReminder {
  step: number;
  status: string;
  skipReason: string | null;
}

/** Mementourile de coș ale unui client (după email), în ordinea pașilor. */
export async function readE2eReminders(email: string): Promise<E2eReminder[]> {
  return withClient(async (db) => {
    const rows = await db.query(
      `select r.step, r.status, r."skipReason" from abandoned_cart_reminder r join "user" u on u.id = r."userId"
        where u.email = $1 order by r."episodeAt", r.step`,
      [email],
    );
    return rows.rows as E2eReminder[];
  });
}

/**
 * Curăță tot ce au creat specurile newsletterului și ale coșului abandonat: abonații cu adresele date sau cu tag-ul, emailurile lor
 * din outbox, cupoanele de bun venit (și legăturile) și mementourile clienților dați. Doar pe adrese precise sau pe tag.
 */
export async function removeE2eNewsletter(options: {
  tag: string;
  emails?: readonly string[];
}): Promise<void> {
  assertE2eTag(options.tag);
  const exact = (options.emails ?? []).map((email) => email.toLowerCase());
  const like = `%-${options.tag}${E2E_NEWSLETTER_DOMAIN}`;
  await withClient(async (db) => {
    const subscribers = await db.query(
      `select id from newsletter_subscriber where email like $1 or email = any($2::text[])`,
      [like, exact],
    );
    const ids = subscribers.rows.map((row) => row.id as string);
    const coupons = await db.query(
      `select "discountId" from newsletter_welcome_coupon where "subscriberId" = any($1::text[])`,
      [ids],
    );
    await db.query(
      `delete from email_dispatch where template like 'marketing.%' and (recipient like $1 or recipient = any($2::text[]))`,
      [like, exact],
    );
    const users = await db.query(`select id from "user" where email = any($1::text[])`, [exact]);
    await db.query(`delete from abandoned_cart_reminder where "userId" = any($1::text[])`, [
      users.rows.map((row) => row.id as string),
    ]);
    await db.query(
      `delete from newsletter_subscriber where id = any($1::text[]) or "userId" = any($2::text[])`,
      [ids, users.rows.map((row) => row.id as string)],
    );
    const discountIds = coupons.rows.map((row) => row.discountId as string);
    // o folosire a cuponului (comanda E2E) se șterge odată cu comanda; cupoanele nefolosite se șterg aici
    await db.query(
      `delete from discount d where d.id = any($1::text[]) and not exists (select 1 from discount_usage u where u."discountId" = d.id)`,
      [discountIds],
    );
    await db.query(`delete from customer_preference where "userId" = any($1::text[])`, [
      users.rows.map((row) => row.id as string),
    ]);
  });
}

/** Codul cuponului de bun venit al unui abonat (pentru verificările din browser; nu se loghează). */
export async function readE2eWelcomeCouponCode(email: string): Promise<string | null> {
  return withClient(async (db) => {
    const row = await db.query(
      `select d.code from newsletter_subscriber s join newsletter_welcome_coupon w on w."subscriberId" = s.id
         join discount d on d.id = w."discountId" where s.email = $1`,
      [email.toLowerCase()],
    );
    return (row.rows[0]?.code as string | undefined) ?? null;
  });
}

/** Un memento de coș abandonat scris direct (pentru capturile ecranului de administrare). */
export async function seedE2eReminder(
  email: string,
  step: number,
  status: "sent" | "skipped" | "queued",
  skipReason: string | null,
): Promise<void> {
  await withClient(async (db) => {
    const user = await db.query(`select id from "user" where email = $1`, [email]);
    const userId = user.rows[0]?.id as string | undefined;
    if (!userId) throw new Error(`Clientul de test ${email} nu există`);
    await db.query(
      `insert into abandoned_cart_reminder (id, "cartId", "userId", step, "episodeAt", status, "skipReason", "sentAt")
       values ('e2e_' || substr(md5(random()::text), 1, 20), 'e2e-cos-' || ($2::int)::text, $1, $2::int, now() - interval '2 days', $3::text, $4::text,
               case when $3::text = 'sent' then now() - interval '1 day' end)`,
      [userId, step, status, skipReason],
    );
  });
}

// ------------------------------------------------------------------------------------------------ feed, analytics și audit SEO (17d)

/** Un GTIN-13 valid (cifra de control calculată), distinct pe `seed`. */
export function e2eGtin(seed: number): string {
  const body = String(400_000_000_0000 + seed).slice(0, 12);
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

const E2E_FEED_MEDIA_PREFIX = "e2e-feed-";

/**
 * Face un produs de test eligibil pentru feed: EAN valid pe variantă (sau `null`: fără cod de bare) și o imagine «gata» (rând media cu variantă «large», fără fișier
 * real: feed-ul doar compune adresa). Rândul media poartă numele `e2e-feed-<tag>-…`, șters cu `removeE2eFeedMedia`.
 */
export async function makeE2eFeedEligible(
  product: { productId: string; variantId: string },
  tag: string,
  gtin: string | null,
): Promise<void> {
  assertE2eTag(tag);
  await withClient(async (db) => {
    await db.query(`update product_variant set ean = $2, "updatedAt" = now() where id = $1`, [
      product.variantId,
      gtin,
    ]);
    const key = `${tag}-${product.productId}`;
    const media = await db.query(
      `insert into media (id, status, mime, "sizeBytes", width, height, checksum, "originalName", "storageKey", variants, alt, tags, "createdAt", "updatedAt")
       values (gen_random_uuid()::text, 'ready', 'image/png', 100, 1600, 900, $1, $2, $3,
         jsonb_build_array(jsonb_build_object('name','large','format','webp','mime','image/webp','key',$4::text,'width',1600,'height',900,'sizeBytes',10)),
         'Imagine de test', '{}', now(), now()) returning id`,
      [
        "f".repeat(64),
        `${E2E_FEED_MEDIA_PREFIX}${key}.png`,
        `public/media/e2e-feed-${key}/original.png`,
        `public/media/e2e-feed-${key}/large.webp`,
      ],
    );
    await db.query(
      `insert into product_media (id, "productId", "mediaId", position) values (gen_random_uuid()::text, $1, $2, 0)`,
      [product.productId, media.rows[0]?.id as string],
    );
  });
}

/** Șterge rândurile media create de `makeE2eFeedEligible` pentru acest tag (după ștergerea produselor). */
export async function removeE2eFeedMedia(tag: string): Promise<void> {
  assertE2eTag(tag);
  await withClient(async (db) => {
    await db.query(`delete from media where "originalName" like $1`, [
      `${E2E_FEED_MEDIA_PREFIX}${tag}-%`,
    ]);
  });
}

/** Câmpurile SEO și descrierea unui produs de test (pentru auditul SEO și datele structurate). `null` = golește câmpul. */
export async function setE2eProductSeo(
  slug: string,
  fields: {
    title?: string;
    seoTitle?: string | null;
    seoDescription?: string | null;
    description?: string | null;
  },
): Promise<void> {
  await withClient(async (db) => {
    if (fields.title !== undefined) {
      await db.query(`update product set title = $2, "updatedAt" = now() where slug = $1`, [
        slug,
        fields.title,
      ]);
    }
    if (fields.seoTitle !== undefined) {
      await db.query(`update product set "seoTitle" = $2, "updatedAt" = now() where slug = $1`, [
        slug,
        fields.seoTitle,
      ]);
    }
    if (fields.seoDescription !== undefined) {
      await db.query(
        `update product set "seoDescription" = $2, "updatedAt" = now() where slug = $1`,
        [slug, fields.seoDescription],
      );
    }
    if (fields.description !== undefined) {
      await db.query(`update product set description = $2, "updatedAt" = now() where slug = $1`, [
        slug,
        fields.description,
      ]);
    }
  });
}

/** Declarațiile de retragere ale fișierului (după eticheta din adresă), cu șabloanele emailurilor puse în coadă. */
export async function readE2eWithdrawals(
  tag: string,
): Promise<{ number: number; email: string; orderMatch: string; templates: string[] }[]> {
  return withClient(async (db) => {
    const result = await db.query(
      `select w.number, w.email, w."orderMatch",
              array(select d.template from email_dispatch d
                    where d."eventKey" = 'withdrawal:' || w.id order by d.template) as templates
       from withdrawal_statement w where w.email like $1 order by w.number`,
      [`%${tag}%`],
    );
    return result.rows as {
      number: number;
      email: string;
      orderMatch: string;
      templates: string[];
    }[];
  });
}

export async function removeE2eWithdrawals(tag: string): Promise<void> {
  const like = `%${tag}%`;
  await withClient(async (db) => {
    await db.query(
      `delete from email_dispatch d using withdrawal_statement w
       where d."eventKey" = 'withdrawal:' || w.id and w.email like $1`,
      [like],
    );
    await db.query(`delete from withdrawal_statement where email like $1`, [like]);
  });
}

/** Lucrările, tipurile și fișierele de probă ale modulului «Lucrări» (mini-faza `lucrari`): doar cele cu eticheta fișierului. */
export async function removeE2ePortfolio(tag: string): Promise<void> {
  const like = `%${tag}%`;
  await withClient(async (db) => {
    await db.query(
      `delete from slug_redirect where kind = 'portfolio'
       and "targetId" in (select id from portfolio_work where title like $1)`,
      [like],
    );
    await db.query(`delete from portfolio_work where title like $1`, [like]);
    await db.query(`delete from portfolio_type where name like $1`, [like]);
    await db.query(`delete from media where "originalName" like $1`, [like]);
  });
}

/**
 * Rânduri pe care fluxurile E2E nu le creează direct, ca fiecare ecran din administrare să aibă ce arăta
 * (mini-faza `admin-ecrane`): un voucher, un cont de puncte, o pagină, o lucrare. Toate poartă eticheta
 * fișierului și se șterg cu `removeE2eAdminExtras(tag)`, ÎNAINTEA comenzilor.
 */
export async function seedE2eAdminExtras(tag: string, clientEmail: string): Promise<void> {
  assertE2eTag(tag);
  await withClient(async (db) => {
    // voucherul se naște cu soldul 0; soldul îl pune registrul («issue»), ca în aplicație
    const voucher = await db.query(
      `insert into voucher (id, code, "initialValueMinor", "balanceMinor", status, "issuedToEmail", "expiresAt")
       values (gen_random_uuid()::text, $1, 20000, 0, 'active', $2, now() + interval '200 days') returning id`,
      [
        `E2E${tag}PROBAVOUCHER0000000`
          .replace(/[^a-z0-9]/gi, "")
          .slice(0, 24)
          .toUpperCase(),
        `voucher-${tag}${E2E_ORDER_EMAIL_DOMAIN}`,
      ],
    );
    await db.query(
      `insert into voucher_transaction (id, "voucherId", type, "amountMinor", "idempotencyKey")
       values (gen_random_uuid()::text, $1, 'issue', 20000, gen_random_uuid()::text)`,
      [voucher.rows[0]?.id as string],
    );
    const user = await db.query(`select id from "user" where email = $1`, [clientEmail]);
    const userId = user.rows[0]?.id as string | undefined;
    if (!userId) throw new Error(`Clientul de test ${clientEmail} nu există`);
    // contul pornește de la 0; soldul îl pune registrul (o ajustare manuală), ca în aplicație
    await db.query(
      `insert into loyalty_account ("customerId", balance) values ($1, 0) on conflict ("customerId") do nothing`,
      [userId],
    );
    await db.query(
      `insert into loyalty_transaction (id, "customerId", type, points, reason, "actorId", "idempotencyKey")
       values (gen_random_uuid()::text, $1, 'adjust', 120, 'Puncte de probă', $1, gen_random_uuid()::text)`,
      [userId],
    );
    await db.query(
      `insert into page (id, slug, title, "updatedAt")
       values (gen_random_uuid()::text, $1, $2, now())`,
      [`e2e-ecran-${tag}`, `Despre livrarea echipamentelor ${tag}`],
    );
    const type = await db.query(
      `insert into portfolio_type (id, slug, name, "updatedAt")
       values (gen_random_uuid()::text, $1, $2, now()) returning id`,
      [`e2e-ecran-tip-${tag}`, `Piscine exterioare ${tag}`],
    );
    await db.query(
      `insert into portfolio_work (id, slug, title, "typeId", locality, "updatedAt")
       values (gen_random_uuid()::text, $1, $2, $3, 'Cluj-Napoca', now())`,
      [
        `e2e-ecran-lucrare-${tag}`,
        `Piscină cu pompă de căldură ${tag}`,
        type.rows[0]?.id as string,
      ],
    );
    // o încercare de plată cu cardul, ca lista de plăți și fișa ei să aibă ce arăta (se șterge odată cu comanda)
    const payment = await db.query(
      `insert into payment (id, "orderId", provider, method, "amountMinor", status, "attemptNo", mode, "updatedAt")
       select gen_random_uuid()::text, o.id, 'demo', 'card', o."totalMinor", 'failed',
              1 + coalesce((select max(p."attemptNo") from payment p where p."orderId" = o.id), 0), 'demo', now()
       from customer_order o where o."customerId" = $1 and o."totalMinor" > 0 order by o."placedAt" limit 1`,
      [userId],
    );
    if (payment.rowCount !== 1)
      throw new Error(`Clientul de test ${clientEmail} nu are nicio comandă`);
  });
}

export async function removeE2eAdminExtras(tag: string): Promise<void> {
  assertE2eTag(tag);
  const like = `%${tag}%`;
  await withClient(async (db) => {
    await db.query(`delete from voucher where "issuedToEmail" like $1`, [like]);
    await db.query(`delete from page where slug like $1`, [like]);
    // doar rândurile lucrărilor: fișierele media rămân în seama curățării care le-a creat
    await db.query(`delete from portfolio_work where slug like $1`, [like]);
    await db.query(`delete from portfolio_type where slug like $1`, [like]);
  });
}

/**
 * Ce trimite formularul de creare a contului când clientul bifează acordul: versiunea valabilă acum, compusă ca pe server
 * (`composeCheckoutConsent`) din paginile publicate. Specurile care creează conturi direct prin API o trimit cu contul.
 */
export async function acceptedTerms(): Promise<{ acceptTerms: true; termsVersion: string }> {
  const rows = await withClient(async (client) => {
    const result = await client.query<{ kind: string; versionNumber: number }>(
      `SELECT d."kind", v."versionNumber" FROM "legal_document_version" v
         JOIN "legal_document" d ON d."id" = v."documentId"
        WHERE v."status" = 'published' AND v."publishedAt" IS NOT NULL AND d."kind" IN ('terms', 'privacy')`,
    );
    return result.rows;
  });
  const numberOf = (kind: string) => rows.find((row) => row.kind === kind)?.versionNumber;
  const terms = numberOf("terms");
  const privacy = numberOf("privacy");
  const termsVersion =
    terms === undefined || privacy === undefined
      ? "provizoriu-1"
      : `terms=${terms};privacy=${privacy}`;
  return { acceptTerms: true, termsVersion };
}
