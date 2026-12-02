import { randomUUID } from "node:crypto";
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
import type { MediaUsageRegistry } from "../media/usage";
import {
  cmsMedia,
  cmsWorld,
  heroBlock,
  makePage,
  roleSubject,
  type CmsWorld,
} from "../test-utils/cms-fixtures";
import { inRolledBackTransaction } from "../test-utils/rollback";
import { PresetService } from "./preset-service";

/**
 * Un fișier folosit într-o pagină (ciornă SAU varianta publicată) nu se poate șterge din bibliotecă; se verifică prin
 * serviciul real al bibliotecii și registrul real de utilizare, exact ce primește aplicația.
 */
const db = getDb();
let base: string;
let storage: LocalStorageDriver;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), "ecom-cms-media-"));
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

type Context = CmsWorld & {
  library: MediaLibraryService;
  presets: PresetService;
  usage: MediaUsageRegistry;
  remove: (mediaId: string) => Promise<readonly { label: string; href?: string }[] | "deleted">;
};

async function run<T>(fn: (context: Context) => Promise<T>): Promise<T> {
  return inRolledBackTransaction(db, async (tx) => {
    const world = await cmsWorld(tx);
    const usage = createMediaUsageRegistry(tx);
    const library = new MediaLibraryService({
      store: createPrismaLibraryStore(tx),
      storage,
      audit: new AuditService(world.audit),
      usage,
      processing: createPrismaProcessingStore(tx),
      queue: { enqueueProcess: async () => undefined },
    });
    const owner = roleSubject("owner");
    return fn({
      ...world,
      library,
      usage,
      presets: new PresetService({ db: tx, audit: new AuditService(world.audit) }),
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

describe("providerul de utilizare media al blocurilor salvate", () => {
  it("un fișier dintr-un bloc salvat nu se poate șterge; refuzul numește toate locurile; fără ele, se șterge", async () => {
    await run(async (c) => {
      const media = await cmsMedia(c.tx);
      const { id: presetId } = await c.presets.create(c.editor, {
        name: "Banner de vară",
        block: heroBlock(media.id),
      });
      expect(await c.remove(media.id)).toEqual([
        {
          kind: "block_preset",
          label: "Bloc salvat: Banner de vară",
          href: "/admin/continut/blocuri",
        },
      ]);
      const copy = await c.presets.instantiate(c.editor, presetId);
      const { id } = await makePage(c, { title: "Despre", blocks: [copy] });
      expect(await c.remove(media.id)).toMatchObject([
        { label: "Pagină: Despre" },
        { label: "Bloc salvat: Banner de vară" },
      ]);
      await c.pages.delete(c.editor, id);
      expect(await c.remove(media.id)).toHaveLength(1);
      await c.presets.delete(c.editor, presetId);
      expect(await c.remove(media.id)).toBe("deleted");
    });
  });

  it("providerul e în registrul real al nucleului", () => {
    expect(createMediaUsageRegistry(db).names).toContain("block-preset-media");
  });
});

describe("providerul de utilizare media al paginilor", () => {
  it("un fișier din ciornă (nepublicat) nu se poate șterge; refuzul numește pagina și duce la editarea ei", async () => {
    await run(async (c) => {
      const media = await cmsMedia(c.tx);
      const { id } = await makePage(
        c,
        { title: "Despre piscine", blocks: [heroBlock(media.id)] },
        { publish: false },
      );
      expect(await c.remove(media.id)).toEqual([
        { kind: "page", label: "Pagină: Despre piscine", href: `/admin/continut/pagini/${id}` },
      ]);
    });
  });

  it("un fișier rămas doar în varianta publicată nu se poate șterge; după ce e scos din ambele, se șterge", async () => {
    await run(async (c) => {
      const media = await cmsMedia(c.tx);
      const { id, input } = await makePage(c, { blocks: [heroBlock(media.id)] });
      await c.pages.saveDraft(c.editor, id, { ...input, blocks: [heroBlock(null)] });
      expect(await c.remove(media.id)).toHaveLength(1);
      await c.pages.publish(c.editor, id);
      expect(await c.remove(media.id)).toBe("deleted");
    });
  });

  it("ștergerea paginii eliberează fișierul; pagina de start apare cu numele ei", async () => {
    await run(async (c) => {
      const media = await cmsMedia(c.tx);
      const home = await c.pages.createHome(c.editor);
      await c.pages.saveDraft(c.editor, home.id, {
        title: "Pagina de start",
        slug: "",
        seoTitle: "",
        seoDescription: "",
        noindex: false,
        blocks: [heroBlock(media.id)],
      });
      expect(await c.remove(media.id)).toMatchObject([{ label: "Pagina de start" }]);
      const { id } = await makePage(c, { blocks: [heroBlock(media.id)] });
      await c.pages.saveDraft(c.editor, home.id, {
        title: "Pagina de start",
        slug: "",
        seoTitle: "",
        seoDescription: "",
        noindex: false,
        blocks: [],
      });
      expect(await c.remove(media.id)).toHaveLength(1);
      await c.pages.delete(c.editor, id);
      expect(await c.remove(media.id)).toBe("deleted");
    });
  });

  it("dacă un provider cade, ștergerea eșuează (fail-closed) și fișierul rămâne", async () => {
    await run(async (c) => {
      const media = await cmsMedia(c.tx);
      c.usage.register({
        name: `stricat-${randomUUID()}`,
        findUsages: async () => {
          throw new Error("provider căzut");
        },
      });
      await expect(c.remove(media.id)).rejects.toThrow("provider căzut");
      expect(await c.tx.media.count({ where: { id: media.id } })).toBe(1);
    });
  });

  it("providerul e în registrul real al nucleului", () => {
    expect(createMediaUsageRegistry(db).names).toContain("page-media");
  });
});
