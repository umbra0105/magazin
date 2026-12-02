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

/**
 * Imaginile bannerelor (Faza 16c) nu se pot șterge din biblioteca media, nici cât bannerul e activ, nici cât e oprit.
 * Prin serviciul real al bibliotecii și registrul real de utilizare, exact ce primește aplicația.
 */
const db = getDb();
let base: string;
let storage: LocalStorageDriver;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), "ecom-banner-media-"));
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

async function banner(
  tx: TestTx,
  name: string,
  images: { desktop: string; mobile?: string },
  isActive: boolean,
) {
  const row = await tx.banner.create({
    data: {
      name,
      placement: "home-top",
      title: "T",
      imageMediaId: images.desktop,
      imageAlt: "O piscină",
      imageMobileMediaId: images.mobile ?? null,
      isActive,
    },
  });
  for (const mediaId of new Set([images.desktop, ...(images.mobile ? [images.mobile] : [])])) {
    await tx.bannerMedia.create({ data: { bannerId: row.id, mediaId } });
  }
  return row.id;
}

describe("imaginile bannerelor în biblioteca media", () => {
  it("un fișier dintr-un banner activ sau oprit nu se șterge; refuzul numește bannerele și duce la ele", async () => {
    await run(async ({ tx, remove }) => {
      const [desktop, mobile] = [await cmsMedia(tx), await cmsMedia(tx)];
      const suffix = uid();
      const live = await banner(
        tx,
        `A ${suffix}`,
        { desktop: desktop.id, mobile: mobile.id },
        true,
      );
      const off = await banner(tx, `B ${suffix}`, { desktop: desktop.id }, false);
      expect(await remove(desktop.id)).toMatchObject([
        { label: `Banner: A ${suffix}`, href: `/admin/continut/bannere/${live}` },
        { label: `Banner: B ${suffix}`, href: `/admin/continut/bannere/${off}` },
      ]);
      expect(await remove(mobile.id)).toMatchObject([{ label: `Banner: A ${suffix}` }]);
      expect(await tx.media.count({ where: { id: { in: [desktop.id, mobile.id] } } })).toBe(2);
    });
  });

  it("după ștergerea bannerului sau scoaterea imaginii, fișierul se poate șterge", async () => {
    await run(async ({ tx, remove }) => {
      const [first, second] = [await cmsMedia(tx), await cmsMedia(tx)];
      const deleted = await banner(tx, `C ${uid()}`, { desktop: first.id }, true);
      const edited = await banner(tx, `D ${uid()}`, { desktop: second.id }, false);
      await tx.banner.delete({ where: { id: deleted } });
      await tx.bannerMedia.deleteMany({ where: { bannerId: edited } });
      expect(await remove(first.id)).toBe("deleted");
      expect(await remove(second.id)).toBe("deleted");
    });
  });

  it("providerul e în registrul real al nucleului", () => {
    expect(createMediaUsageRegistry(db).names).toContain("banner-media");
  });
});
