import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { DomainError, ValidationError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { cmsMedia, roleSubject } from "../test-utils/cms-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { pickBanner } from "./banner-rules";
import { readBannerCandidates } from "./banner-public";
import { BannerService } from "./banner-service";
import { CMS_TAG } from "./constants";
import { cmsIssuesOf } from "./errors";

/**
 * Bannerele (Faza 16c), pe Postgres real, în tranzacție anulată: drepturi în serviciu, date în ora magazinului păstrate în
 * UTC, legăturile media ținute la zi, audit, invalidare, iar ce e programat sau expirat nu ajunge în vitrină. Toate
 * momentele pleacă din `NOW`, injectat în serviciu și în cititorul public.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 9).toString("base64")),
});
const NOW = new Date("2031-05-10T12:00:00Z");
const MINUTE = 60_000;
/** Ora magazinului (București, vara: UTC+3), relativ la `NOW`. */
const local = (minutes: number): string => {
  const at = new Date(NOW.getTime() + minutes * MINUTE + 180 * MINUTE);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(at.getUTCDate())}.${two(at.getUTCMonth() + 1)}.${at.getUTCFullYear()} ${two(at.getUTCHours())}:${two(at.getUTCMinutes())}`;
};

function world(tx: TestTx) {
  const audit = new MemoryAudit();
  const invalidated: string[][] = [];
  return {
    tx,
    audit,
    invalidated,
    editor: roleSubject("editor"),
    manager: roleSubject("manager"),
    reader: roleSubject("editor", ["admin.access", "content.read"]),
    banners: new BannerService({
      db: tx,
      audit: new AuditService(audit),
      invalidate: (tags) => {
        invalidated.push([...tags]);
      },
      now: () => NOW,
      getTimeZone: async () => "Europe/Bucharest",
    }),
  };
}

type World = ReturnType<typeof world>;

const run = <T>(fn: (context: World) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => {
    await tx.banner.deleteMany({});
    const context = world(tx);
    await tx.user.create({
      data: { id: context.editor.userId, name: "Editor", email: context.editor.email },
    });
    return fn(context);
  });

const campaign = (over: Record<string, unknown> = {}) => ({
  name: "Campanie",
  placement: "home-top",
  title: "Reduceri de sezon",
  text: "",
  href: "",
  tone: "brand",
  startsAt: "",
  endsAt: "",
  priority: "0",
  imageMediaId: null,
  imageMobileMediaId: null,
  imageAlt: "",
  isActive: true,
  ...over,
});
const announcement = (over: Record<string, unknown> = {}) =>
  campaign({ placement: "announcement", title: "", text: "Livrare gratuită", ...over });

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
    return "ok";
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
};

const issues = async (promise: Promise<unknown>): Promise<string[]> => {
  try {
    await promise;
    return [];
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    return cmsIssuesOf(error).map((issue) => issue.path);
  }
};

describe("crearea și editarea unui banner", () => {
  it("datele se scriu în ora magazinului și se păstrează în UTC", async () => {
    await run(async (c) => {
      const { id } = await c.banners.create(
        c.editor,
        campaign({ startsAt: local(60), endsAt: local(120), priority: "7" }),
      );
      const row = await c.tx.banner.findUniqueOrThrow({ where: { id } });
      expect(row.startsAt?.getTime()).toBe(NOW.getTime() + 60 * MINUTE);
      expect(row.endsAt?.getTime()).toBe(NOW.getTime() + 120 * MINUTE);
      expect(row).toMatchObject({ priority: 7, authorId: c.editor.userId, text: null, href: null });
      expect(await c.banners.get(c.editor, id)).toMatchObject({
        startsAt: local(60),
        endsAt: local(120),
        status: "scheduled",
      });
      expect(c.invalidated).toEqual([[CMS_TAG]]);
    });
  });

  it("verifică fiecare câmp și pune problema la locul ei", async () => {
    await run(async (c) => {
      const create = (input: Record<string, unknown>) => issues(c.banners.create(c.editor, input));
      expect(await create(campaign({ name: " " }))).toContain("name");
      expect(await create(campaign({ placement: "popup" }))).toContain("placement");
      expect(await create(campaign({ title: "" }))).toContain("title");
      expect(await create(announcement({ text: "" }))).toContain("text");
      expect(await create(announcement({ text: "a".repeat(201) }))).toContain("text");
      expect(await create(campaign({ href: "javascript:alert(1)" }))).toContain("href");
      expect(await create(campaign({ href: "//alt.test" }))).toContain("href");
      expect(await create(campaign({ startsAt: "mâine" }))).toContain("startsAt");
      expect(await create(campaign({ endsAt: "31.02.2031 10:00" }))).toContain("endsAt");
      expect(await create(campaign({ startsAt: local(60), endsAt: local(60) }))).toContain(
        "endsAt",
      );
      for (const priority of ["-1", "1001", "1,5", "abc"]) {
        expect(await create(campaign({ priority })), priority).toContain("priority");
      }
      expect(await c.tx.banner.count()).toBe(0);
      expect(c.audit.rows).toHaveLength(0);
    });
  });

  it("imaginea cere text alternativ, trebuie să fie o imagine folosibilă, iar anunțul n-are imagine", async () => {
    await run(async (c) => {
      const image = await cmsMedia(c.tx);
      const pdf = await cmsMedia(c.tx, { mime: "application/pdf" });
      const broken = await cmsMedia(c.tx, { status: "failed" });
      const create = (input: Record<string, unknown>) => issues(c.banners.create(c.editor, input));
      expect(await create(campaign({ imageMediaId: image.id }))).toContain("imageAlt");
      expect(await create(campaign({ imageMobileMediaId: image.id }))).toContain("imageMediaId");
      for (const mediaId of [pdf.id, broken.id, "nu-exista"]) {
        expect(await create(campaign({ imageMediaId: mediaId, imageAlt: "a" }))).toContain(
          "imageMediaId",
        );
      }
      expect(await create(announcement({ imageMediaId: image.id, imageAlt: "a" }))).toContain(
        "imageMediaId",
      );
    });
  });

  it("legăturile media urmează exact imaginile bannerului", async () => {
    await run(async (c) => {
      const [desktop, mobile] = [await cmsMedia(c.tx), await cmsMedia(c.tx)];
      const linked = async () =>
        (await c.tx.bannerMedia.findMany({ select: { mediaId: true } }))
          .map((r) => r.mediaId)
          .sort();
      const { id } = await c.banners.create(
        c.editor,
        campaign({ imageMediaId: desktop.id, imageMobileMediaId: mobile.id, imageAlt: "Piscină" }),
      );
      expect(await linked()).toEqual([desktop.id, mobile.id].sort());
      await c.banners.update(c.editor, id, campaign({ imageMediaId: mobile.id, imageAlt: "P" }));
      expect(await linked()).toEqual([mobile.id]);
      await c.banners.update(c.editor, id, campaign());
      expect(await linked()).toEqual([]);
    });
  });

  it("«Dezactivează», «Activează» și ștergerea; fiecare scriere intră în jurnal, fără texte", async () => {
    await run(async (c) => {
      const { id } = await c.banners.create(
        c.editor,
        campaign({ name: "Nume-santinelă", title: "Titlu-santinelă" }),
      );
      await c.banners.update(
        c.editor,
        id,
        campaign({ name: "Nume-santinelă", title: "Alt-titlu-santinelă", priority: "3" }),
      );
      await c.banners.setActive(c.editor, id, false);
      await c.banners.setActive(c.editor, id, false);
      await c.banners.setActive(c.editor, id, true);
      await c.banners.delete(c.editor, id);
      expect(c.audit.rows.map((row) => row.action)).toEqual([
        "cms.banner.create",
        "cms.banner.update",
        "cms.banner.deactivate",
        "cms.banner.activate",
        "cms.banner.delete",
      ]);
      expect(c.audit.rows[1]?.after).toMatchObject({ changed: ["title", "priority"] });
      expect(c.audit.rows.every((row) => row.entity === "banner" && row.entityId === id)).toBe(
        true,
      );
      expect(JSON.stringify(c.audit.rows)).not.toContain("santinelă");
      expect(c.invalidated).toHaveLength(5);
      expect(await codeOf(c.banners.get(c.editor, id))).toBe("CMS_BANNER_NOT_FOUND");
    });
  });
});

describe("drepturile se verifică în serviciu", () => {
  it("cu `content.read` doar se citește; fără el nu se vede nimic", async () => {
    await run(async (c) => {
      const { id } = await c.banners.create(c.editor, campaign());
      await c.banners.list(c.reader);
      await c.banners.get(c.reader, id);
      for (const write of [
        () => c.banners.create(c.reader, campaign()),
        () => c.banners.update(c.reader, id, campaign()),
        () => c.banners.setActive(c.reader, id, false),
        () => c.banners.delete(c.reader, id),
      ]) {
        expect(await codeOf(write())).toBe("AUTH_FORBIDDEN");
      }
      expect(await codeOf(c.banners.list(c.manager))).toBe("AUTH_FORBIDDEN");
      expect(await codeOf(c.banners.get(c.manager, id))).toBe("AUTH_FORBIDDEN");
      expect(await codeOf(c.banners.list(null))).toBe("AUTH_UNAUTHENTICATED");
      expect(await c.tx.banner.count()).toBe(1);
    });
  });
});

describe("ce ajunge în vitrină", () => {
  const read = (c: World, at: Date) => readBannerCandidates(c.tx, storage, at);
  const shown = async (c: World, fetchedAt: Date, viewedAt: Date) =>
    pickBanner(await read(c, fetchedAt), "home-top", viewedAt.getTime())?.title ?? null;
  const later = (minutes: number) => new Date(NOW.getTime() + minutes * MINUTE);

  it("un banner programat nu se vede înainte de start și apare singur după, fără nicio salvare", async () => {
    await run(async (c) => {
      await c.banners.create(c.editor, campaign({ startsAt: local(10), title: "Programat" }));
      expect(await shown(c, NOW, NOW)).toBeNull();
      expect(await shown(c, NOW, later(9))).toBeNull();
      // aceeași listă citită înainte (cum o ține cache-ul), privită după start
      expect(await shown(c, NOW, later(10))).toBe("Programat");
    });
  });

  it("un banner expirat dispare și din lista citită cât era activ", async () => {
    await run(async (c) => {
      await c.banners.create(c.editor, campaign({ endsAt: local(1), title: "Scurt" }));
      expect(await shown(c, NOW, NOW)).toBe("Scurt");
      expect(await shown(c, NOW, later(1))).toBeNull();
      expect(await read(c, later(1))).toEqual([]);
    });
  });

  it("bannerele oprite nu se citesc deloc; imaginile vin din biblioteca media", async () => {
    await run(async (c) => {
      const image = await cmsMedia(c.tx);
      const variant = { name: "large", format: "webp", mime: "image/webp", sizeBytes: 5 };
      await c.tx.media.update({
        where: { id: image.id },
        data: {
          variants: [
            { ...variant, key: `public/media/${image.id}/large.webp`, width: 8, height: 4 },
          ],
        },
      });
      await c.banners.create(c.editor, campaign({ isActive: false, title: "Oprit" }));
      await c.banners.create(
        c.editor,
        campaign({ title: "Cu poză", imageMediaId: image.id, imageAlt: "Piscină" }),
      );
      const list = await read(c, NOW);
      expect(list.map((b) => b.title)).toEqual(["Cu poză"]);
      expect(list[0]?.image).toMatchObject({ alt: "Piscină", mobile: null });
      expect(list[0]?.image?.desktop.src).toContain("/media/");
      expect(JSON.stringify(list)).not.toContain("Campanie");
    });
  });
});
