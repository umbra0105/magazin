import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { createMediaUsageRegistry } from "../catalog/media-usage";
import { MediaInUseError, MediaLibraryService } from "../media/library";
import { createPrismaLibraryStore } from "../media/library-store";
import { createPrismaProcessingStore } from "../media/processing-store";
import { cmsMedia, roleSubject, uid } from "../test-utils/cms-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/** Copertele și imaginile din articole (Faza 16c) nu se pot șterge din biblioteca media, oricare ar fi starea articolului. */
const db = getDb();
let base: string;
let storage: LocalStorageDriver;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), "ecom-blog-media-"));
  storage = new LocalStorageDriver({
    rootDir: join(base, "s"),
    appUrl: "https://magazin.test",
    signingKey: deriveSigningKey(Buffer.alloc(32, 7).toString("base64")),
  });
});

afterAll(async () => {
  await rm(base, { recursive: true, force: true });
  await db.$disconnect();
});

async function run<T>(
  fn: (context: {
    tx: TestTx;
    remove: (mediaId: string) => Promise<readonly { label: string; href?: string }[] | "deleted">;
  }) => Promise<T>,
): Promise<T> {
  return inRolledBackTransaction(db, async (tx) => {
    const library = new MediaLibraryService({
      store: createPrismaLibraryStore(tx),
      storage,
      audit: new AuditService(new MemoryAudit()),
      usage: createMediaUsageRegistry(tx),
      processing: createPrismaProcessingStore(tx),
      queue: { enqueueProcess: async () => undefined },
    });
    const owner = roleSubject("owner");
    return fn({
      tx,
      remove: async (mediaId) => {
        try {
          await library.delete(owner, mediaId);
          return "deleted";
        } catch (error) {
          if (error instanceof MediaInUseError) return error.usages;
          throw error;
        }
      },
    });
  });
}

async function post(tx: TestTx, title: string, mediaIds: string[]) {
  const row = await tx.blogPost.create({
    data: { slug: `a-${uid()}`, title, authorName: "Redacția" },
  });
  for (const mediaId of mediaIds) {
    await tx.blogPostMedia.create({ data: { postId: row.id, mediaId } });
  }
  return row.id;
}

describe("fișierele articolelor în biblioteca media", () => {
  it("un fișier dintr-un articol nu se șterge; refuzul numește articolele și duce la ele", async () => {
    await run(async ({ tx, remove }) => {
      const file = await cmsMedia(tx);
      const suffix = uid();
      const a = await post(tx, `A ${suffix}`, [file.id]);
      const b = await post(tx, `B ${suffix}`, [file.id]);
      expect(await remove(file.id)).toMatchObject([
        { label: `Articol: A ${suffix}`, href: `/admin/continut/blog/${a}` },
        { label: `Articol: B ${suffix}`, href: `/admin/continut/blog/${b}` },
      ]);
      await tx.blogPost.delete({ where: { id: a } });
      await tx.blogPostMedia.deleteMany({ where: { postId: b } });
      expect(await remove(file.id)).toBe("deleted");
    });
  });

  it("providerul e în registrul real al nucleului", () => {
    expect(createMediaUsageRegistry(db).names).toContain("blog-media");
  });
});
