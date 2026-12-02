import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanupE2eUsers } from "./cleanup-e2e-users";

const url = process.env["DATABASE_URL"];

describe("cleanupE2eUsers", () => {
  const client = new Client({ connectionString: url });
  const suffix = randomUUID().slice(0, 8);
  const e2eEmail = `e2e-cleanup-${suffix}@example.test`;
  const realEmail = `cleanup-keep-${suffix}@example.com`;

  beforeAll(async () => {
    await client.connect();
  });

  afterAll(async () => {
    await client.query(`delete from "user" where email = $1`, [realEmail]);
    await client.end();
  });

  async function insertUser(id: string, email: string): Promise<void> {
    await client.query(
      `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       values ($1, $2, $3, false, now(), now())`,
      [id, "Test", email],
    );
  }

  it("șterge conturile e2e-* și le lasă pe celelalte", async () => {
    await insertUser(`u-${suffix}-a`, e2eEmail);
    await insertUser(`u-${suffix}-b`, realEmail);

    const removed = await cleanupE2eUsers(url);
    expect(removed).toBeGreaterThanOrEqual(1);

    const left = await client.query(`select email from "user" where email = any($1)`, [
      [e2eEmail, realEmail],
    ]);
    expect(left.rows.map((r: { email: string }) => r.email)).toEqual([realEmail]);
  });

  it("șterge și conturile cu puncte de loialitate (contul de puncte ține clientul cu RESTRICT)", async () => {
    const id = `u-${suffix}-p`;
    await insertUser(id, `e2e-puncte-${suffix}@example.test`);
    await client.query(
      `insert into loyalty_account ("customerId", "updatedAt") values ($1, now())`,
      [id],
    );
    await client.query(
      `insert into loyalty_transaction (id, "customerId", type, points, reason, "actorId", "idempotencyKey")
       values ($1, $2, 'adjust', 5, 'probă', 'e2e', $1)`,
      [`lt-${suffix}`, id],
    );

    await cleanupE2eUsers(url);

    for (const [table, column] of [
      ["user", "id"],
      ["loyalty_account", "customerId"],
      ["loyalty_transaction", "customerId"],
    ]) {
      const left = await client.query(`select 1 from "${table}" where "${column}" = $1`, [id]);
      expect(left.rowCount, table).toBe(0);
    }
  });

  it("șterge întâi paginile de test și pe cele care folosesc fișiere ale conturilor de test (legătura e RESTRICT)", async () => {
    const userId = `u-${suffix}-m`;
    await insertUser(userId, `e2e-media-${suffix}@example.test`);
    const mediaId = `m-${suffix}`;
    await client.query(
      `insert into media (id, status, mime, "sizeBytes", width, height, checksum, "originalName",
         "storageKey", variants, alt, tags, "uploadedById", "createdAt", "updatedAt")
       values ($1, 'ready', 'image/png', 100, 10, 10, $2, 'x.png', $3, '[]'::jsonb, '', '{}', $4, now(), now())`,
      [mediaId, "e".repeat(64), `public/media/${mediaId}/original.png`, userId],
    );
    // una cu adresă de test, alta cu adresă oarecare, dar care folosește fișierul contului de test
    const pages = [
      [`p-${suffix}-a`, `e2e-proba-${suffix}`],
      [`p-${suffix}-b`, `proba-${suffix}`],
    ];
    for (const [id, slug] of pages) {
      await client.query(
        `insert into page (id, slug, title, "updatedAt") values ($1, $2, 'Probă', now())`,
        [id, slug],
      );
    }
    await client.query(`insert into page_media ("pageId", "mediaId") values ($1, $2)`, [
      pages[1]?.[0],
      mediaId,
    ]);

    await cleanupE2eUsers(url);

    const left = await client.query(`select 1 from page where id = any($1::text[])`, [
      pages.map(([id]) => id),
    ]);
    expect(left.rowCount).toBe(0);
    const media = await client.query(`select 1 from media where id = $1`, [mediaId]);
    expect(media.rowCount).toBe(0);
  });

  it("șterge blocurile salvate de test și pe cele care folosesc fișiere ale conturilor de test", async () => {
    const userId = `u-${suffix}-b2`;
    await insertUser(userId, `e2e-bloc-${suffix}@example.test`);
    const mediaId = `mb-${suffix}`;
    await client.query(
      `insert into media (id, status, mime, "sizeBytes", width, height, checksum, "originalName",
         "storageKey", variants, alt, tags, "uploadedById", "createdAt", "updatedAt")
       values ($1, 'ready', 'image/png', 100, 10, 10, $2, 'x.png', $3, '[]'::jsonb, '', '{}', $4, now(), now())`,
      [mediaId, "d".repeat(64), `public/media/${mediaId}/original.png`, userId],
    );
    // unul cu nume de test, altul cu nume oarecare, dar care folosește fișierul contului de test; al treilea rămâne
    const presets = [
      [`bp-${suffix}-a`, `e2e-proba-${suffix}`],
      [`bp-${suffix}-b`, `proba-${suffix}`],
      [`bp-${suffix}-c`, `pastrat-${suffix}`],
    ];
    for (const [id, name] of presets) {
      await client.query(
        `insert into block_preset (id, name, type, data, "updatedAt")
         values ($1, $2, 'richText', '{"html":""}'::jsonb, now())`,
        [id, name],
      );
    }
    await client.query(`insert into block_preset_media ("presetId", "mediaId") values ($1, $2)`, [
      presets[1]?.[0],
      mediaId,
    ]);

    try {
      await cleanupE2eUsers(url);

      const left = await client.query(`select id from block_preset where id = any($1::text[])`, [
        presets.map(([id]) => id),
      ]);
      expect(left.rows.map((r: { id: string }) => r.id)).toEqual([presets[2]?.[0]]);
      const media = await client.query(`select 1 from media where id = $1`, [mediaId]);
      expect(media.rowCount).toBe(0);
    } finally {
      await client.query(`delete from block_preset where id = any($1::text[])`, [
        presets.map(([id]) => id),
      ]);
    }
  });

  it("refuză o bază fără „test” în nume", async () => {
    await expect(cleanupE2eUsers("postgres://u:p@localhost:5432/ecom")).rejects.toThrow();
  });
});
