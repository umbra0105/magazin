import { Readable } from "node:stream";
import { getDb } from "@ecom/db";
import type { StorageDriver } from "@ecom/integrations";
import { ForbiddenError, UnauthenticatedError } from "@ecom/shared";
import { strToU8, zipSync } from "fflate";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../../audit/audit-service";
import { DEFAULT_THEME_CONTENT, type ThemeContent } from "../../branding/theme-style";
import { MediaService } from "../../media/media-service";
import { createPrismaMediaStore } from "../../media/media-store";
import { PORTFOLIO_WORK_ORDER, PortfolioService } from "../../portfolio/service";
import type { PermissionSubject } from "../../rbac/can";
import { cmsWorld, heroBlock, roleSubject, textBlock, uid } from "../../test-utils/cms-fixtures";
import { inRolledBackTransaction } from "../../test-utils/rollback";
import type { PackageManifestInput } from "./format";
import { ContentPackageError } from "./read";
import { ContentPackageService } from "./service";

/**
 * Pachetul de conținut pe Postgres real, în tranzacții anulate: ciorne, fără suprascriere, a doua încărcare fără dubluri,
 * pachet stricat sau ostil fără nicio scriere, fără permisiune nimic.
 */
const db = getDb();
afterAll(() => db.$disconnect());

function memoryStorage(): StorageDriver {
  const files = new Map<string, Buffer>();
  return {
    async put(key: string, body: Buffer) {
      files.set(key, body);
      return { key, size: body.length, contentType: "application/octet-stream" };
    },
    async get(key: string) {
      const body = files.get(key);
      if (!body) throw new Error("STORAGE_NOT_FOUND");
      return {
        stream: Readable.from([body]),
        object: { key, size: body.length, contentType: "application/octet-stream" },
      };
    },
    async delete(key: string) {
      files.delete(key);
    },
    publicUrl: (key: string) => `/media/${key}`,
  } as unknown as StorageDriver;
}

const ALL = ["admin.access", "content.read", "content.write", "media.write", "settings.write"];

const png = (r: number): Promise<Buffer> =>
  sharp({ create: { width: 24, height: 24, channels: 3, background: { r, g: 40, b: 90 } } })
    .png()
    .toBuffer();

/** Numele unice fac testul independent de ce există deja în bază. */
async function sample(over: (manifest: PackageManifestInput) => void = () => {}) {
  const tag = uid();
  const hero = heroBlock(null);
  const manifest: PackageManifestInput = {
    format: "content-package",
    version: 1,
    name: "Probă",
    media: [
      { key: "poza", file: "media/poza.png" },
      { key: "logo", file: "media/logo.png" },
      { key: "nefolosita", file: "media/nefolosita.png" },
    ],
    workTypes: [{ key: "tip", name: `Tip ${tag}` }],
    pages: [
      {
        key: "acasa",
        title: "Acasă",
        home: true,
        blocks: [
          { type: "hero", data: { ...hero.data, image: { media: "poza", alt: "Bazin" } } },
          {
            type: "portfolioWorks",
            data: {
              kicker: "",
              title: "Lucrări",
              text: "",
              workType: "@tip",
              count: 4,
              layout: "grid",
              linkLabel: "",
              linkHref: "",
            },
          },
        ],
      },
      {
        key: "serviciu",
        title: `Serviciu ${tag}`,
        slug: `serviciu-${tag}`,
        seoDescription: "Descriere",
        blocks: [{ type: "richText", data: textBlock("<p>Text <script>x</script></p>").data }],
      },
    ],
    works: [
      {
        title: `Lucrare ${tag}`,
        slug: `lucrare-${tag}`,
        type: "tip",
        cover: { media: "poza", alt: "Bazin" },
        servicePage: "serviciu",
        clientRequest: "<p>Cerință</p>",
      },
    ],
    menus: {
      "header-extra": [{ label: `Meniu ${tag}`, page: "serviciu" }],
      "footer-info": [{ label: `Lucrări ${tag}`, url: "/lucrari" }],
    },
    theme: { logo: "logo", headerCtaLabel: "Ofertă", footerIntro: "Despre noi" },
  };
  over(manifest);
  const bytes = zipSync({
    "manifest.json": strToU8(JSON.stringify(manifest)),
    "media/poza.png": new Uint8Array(await png(1)),
    "media/logo.png": new Uint8Array(await png(2)),
    "media/nefolosita.png": new Uint8Array(await png(3)),
  });
  return { tag, manifest, bytes };
}

const run = <T>(fn: (world: Awaited<ReturnType<typeof setup>>) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => {
    await tx.page.updateMany({ data: { placement: null, publishedPlacement: null } });
    return fn(await setup(await cmsWorld(tx)));
  });

async function setup(world: Awaited<ReturnType<typeof cmsWorld>>) {
  const { tx } = world;
  const audit = new AuditService(world.audit);
  const admin = roleSubject("administrator", ALL);
  await tx.user.create({ data: { id: admin.userId, name: "Admin", email: admin.email } });
  let theme: ThemeContent = { ...DEFAULT_THEME_CONTENT };
  const service = new ContentPackageService({
    db: tx,
    audit,
    pages: world.pages,
    works: new PortfolioService({ db: tx, audit }),
    menus: world.menus,
    media: new MediaService({ store: createPrismaMediaStore(tx), storage: memoryStorage() }),
    imageLimits: async () => ({
      allowedMimeTypes: ["image/png", "image/jpeg", "image/webp"],
      maxInputPixels: 1_000_000,
    }),
    themeContent: async () => theme,
    saveThemeContent: async (value) => {
      theme = value;
    },
    portfolioEnabled: async () => false,
  });
  const counts = async () => ({
    pages: await tx.page.count(),
    works: await tx.portfolioWork.count(),
    media: await tx.media.count(),
    types: await tx.portfolioType.count(),
    menuItems: await tx.menuItem.count(),
  });
  return { ...world, admin, service, counts, theme: () => theme };
}

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => error,
  );

describe("pachetul de conținut", () => {
  it("verificarea spune ce se va întâmpla și nu scrie nimic", async () => {
    await run(async ({ service, admin, counts, audit, theme }) => {
      const { bytes, tag } = await sample();
      const before = await counts();
      const plan = await service.plan(admin, bytes);
      expect(await counts()).toEqual(before);
      expect(audit.rows).toEqual([]);
      expect(theme()).toEqual(DEFAULT_THEME_CONTENT);
      expect(plan.pages.map((page) => page.action)).toEqual(["home-draft", "create"]);
      expect(plan.works.map((work) => work.action)).toEqual(["create"]);
      expect(plan.menus).toEqual([
        { key: "header-extra", add: [`Meniu ${tag}`] },
        { key: "footer-info", add: [`Lucrări ${tag}`] },
      ]);
      expect(plan.theme).toEqual(["logoMediaId", "headerCtaLabel", "footerIntro"]);
      expect(plan.images).toEqual({ total: 3, upload: 2 });
      expect(plan.portfolioOff).toBe(true);
    });
  });

  it("paginile și lucrările intră ciornă, cu referințele rezolvate; imaginile nefolosite nu se încarcă", async () => {
    await run(async ({ service, admin, tx, counts, theme, audit, reader }) => {
      const { bytes, tag } = await sample();
      const before = await counts();
      await service.apply(admin, bytes);
      const after = await counts();
      expect(after.media - before.media).toBe(2);
      expect(after.works - before.works).toBe(1);

      const page = await tx.page.findUniqueOrThrow({ where: { slug: `serviciu-${tag}` } });
      expect([page.status, page.publishedContent]).toEqual(["draft", null]);
      expect(JSON.stringify(page.draftContent)).not.toContain("script");
      expect(await reader.getPublishedPage(`serviciu-${tag}`)).toBeNull();

      const work = await tx.portfolioWork.findUniqueOrThrow({
        where: { slug: `lucrare-${tag}` },
        include: { type: true },
      });
      expect(work.status).toBe("draft");
      expect(work.servicePageId).toBe(page.id);
      expect(work.coverMediaId).not.toBeNull();

      const home = await tx.page.findUniqueOrThrow({ where: { key: "home" } });
      const draft = JSON.stringify(home.draftContent);
      expect(draft).toContain(work.coverMediaId);
      expect(draft).toContain(work.type?.slug);
      // pagina de start publicată rămâne cea dinainte
      expect(JSON.stringify(home.publishedContent)).not.toContain(work.coverMediaId);

      expect(theme()).toMatchObject({ headerCtaLabel: "Ofertă", footerIntro: "Despre noi" });
      expect(theme().logoMediaId).not.toBeNull();
      expect(audit.rows.map((entry) => entry.action)).toContain("cms.package.apply");
    });
  });

  it("lucrările se listează în ordinea din pachet", async () => {
    await run(async ({ service, admin, tx }) => {
      const { bytes, tag } = await sample((m) => {
        const first = m.works?.[0];
        if (first)
          m.works?.push({ ...first, title: `A doua ${first.title}`, slug: `${first.slug}-2` });
      });
      await service.apply(admin, bytes);
      const rows = await tx.portfolioWork.findMany({
        where: { slug: { startsWith: `lucrare-${tag}` } },
        orderBy: PORTFOLIO_WORK_ORDER,
        select: { slug: true },
      });
      expect(rows.map((row) => row.slug)).toEqual([`lucrare-${tag}`, `lucrare-${tag}-2`]);
    });
  });

  it("a doua încărcare nu dublează și nu modifică nimic", async () => {
    await run(async ({ service, admin, tx, counts, theme }) => {
      const { bytes } = await sample();
      await service.apply(admin, bytes);
      const first = await counts();
      const pages = await tx.page.findMany({ orderBy: { id: "asc" } });
      const values = theme();
      const plan = await service.apply(admin, bytes);
      expect(await counts()).toEqual(first);
      expect(await tx.page.findMany({ orderBy: { id: "asc" } })).toEqual(pages);
      expect(theme()).toEqual(values);
      expect(plan.pages.map((page) => page.action)).toEqual(["keep", "keep"]);
      expect(plan.works.map((work) => work.action)).toEqual(["keep"]);
      expect(plan.menus.flatMap((menu) => menu.add)).toEqual([]);
      expect([plan.theme, plan.images.upload]).toEqual([[], 0]);
    });
  });

  it("nu suprascrie o pagină existentă, meniurile primesc doar ce lipsește, iar tema doar câmpurile goale", async () => {
    await run(async ({ service, admin, tx, pages, editor, menus, theme }) => {
      const { bytes, tag, manifest } = await sample();
      const own = await pages.create(editor, { title: "A mea", slug: `serviciu-${tag}` });
      await menus.save(editor, "header-extra", [
        { label: "Al meu", linkType: "url", url: "/contact", openInNewTab: false, children: [] },
      ]);
      // tema deja completată de magazin
      await service.apply(
        admin,
        (await sample((m) => (m.theme = { headerCtaLabel: "Al meu" }))).bytes,
      );
      await service.apply(admin, bytes);
      expect(theme().headerCtaLabel).toBe("Al meu");
      const page = await tx.page.findUniqueOrThrow({ where: { id: own.id } });
      expect([page.title, page.status]).toEqual(["A mea", "draft"]);
      const labels = (await menus.list(admin))
        .find((menu) => menu.key === "header-extra")
        ?.items.map((item) => item.label);
      expect(labels?.[0]).toBe("Al meu");
      expect(labels).toContain(manifest.menus?.["header-extra"]?.[0]?.label);
    });
  });

  it("o pagină de start cu modificări nepublicate nu se atinge", async () => {
    await run(async ({ service, admin, editor, pages, tx }) => {
      const { id } = await pages.createHome(editor);
      const home = await tx.page.findUniqueOrThrow({ where: { id } });
      await pages.saveDraft(editor, id, {
        title: home.title,
        seoTitle: "",
        seoDescription: "",
        noindex: false,
        blocks: [textBlock("<p>munca mea</p>")],
      });
      const { bytes } = await sample();
      const plan = await service.apply(admin, bytes);
      expect(plan.pages[0]?.action).toBe("keep");
      const after = await tx.page.findUniqueOrThrow({ where: { id } });
      expect(JSON.stringify(after.draftContent)).toContain("munca mea");
    });
  });

  it.each(["content.write", "media.write", "settings.write"])(
    "fără %s nu se întâmplă nimic",
    async (missing) => {
      await run(async ({ service, counts }) => {
        const { bytes } = await sample();
        const subject = roleSubject(
          "personalizat",
          ALL.filter((permission) => permission !== missing),
        );
        const before = await counts();
        expect(await failure(service.plan(subject, bytes))).toBeInstanceOf(ForbiddenError);
        expect(await failure(service.apply(subject, bytes))).toBeInstanceOf(ForbiddenError);
        const nobody = null as PermissionSubject | null;
        expect(await failure(service.apply(nobody, bytes))).toBeInstanceOf(UnauthenticatedError);
        expect(await counts()).toEqual(before);
      });
    },
  );

  const hostile: [string, (manifest: PackageManifestInput) => void][] = [
    ["câmp necunoscut (date de firmă)", (m) => Object.assign(m, { company: { phone: "0700" } })],
    ["produse", (m) => Object.assign(m, { products: [] })],
    [
      "mediaId direct din bibliotecă",
      (m) => {
        const data = m.pages?.[0]?.blocks[0]?.data as Record<string, unknown>;
        data["image"] = { mediaId: "altcineva12345", alt: "x" };
      },
    ],
    [
      "imagine inexistentă",
      (m) => {
        const data = m.pages?.[0]?.blocks[0]?.data as Record<string, unknown>;
        data["image"] = { media: "lipsa", alt: "x" };
      },
    ],
    [
      "legătură periculoasă în meniu",
      (m) => {
        m.menus = { "header-extra": [{ label: "x", url: "javascript:alert(1)" }] };
      },
    ],
    [
      "bloc necunoscut",
      (m) => {
        m.pages?.[1]?.blocks.push({ type: "script", data: {} });
      },
    ],
    [
      "adresă de pagină rezervată",
      (m) => {
        const page = m.pages?.[1];
        if (page) page.slug = "cos";
      },
    ],
    [
      "lucrare cu «înainte» fără «după»",
      (m) => {
        const work = m.works?.[0];
        if (work) work.before = { media: "poza", alt: "x" };
      },
    ],
  ];

  it.each(hostile)("respinge, fără nicio scriere: %s", async (_name, mutate) => {
    await run(async ({ service, admin, counts, theme }) => {
      const { bytes } = await sample(mutate);
      const before = await counts();
      expect(await failure(service.apply(admin, bytes))).toBeInstanceOf(ContentPackageError);
      expect(await counts()).toEqual(before);
      expect(theme()).toEqual(DEFAULT_THEME_CONTENT);
    });
  });

  it("respinge o arhivă stricată, fără manifest, cu căi de traversare sau cu un fișier care nu e imagine", async () => {
    await run(async ({ service, admin, counts }) => {
      const { manifest } = await sample();
      const json = strToU8(JSON.stringify(manifest));
      const image = new Uint8Array(await png(9));
      const bad = [
        strToU8("nu sunt o arhivă"),
        zipSync({ "media/poza.png": image }),
        zipSync({ "manifest.json": json, "../afara.png": image }),
        zipSync({ "manifest.json": strToU8("{") }),
        zipSync({
          "manifest.json": json,
          "media/poza.png": strToU8("<svg onload=alert(1)>"),
          "media/logo.png": image,
          "media/nefolosita.png": image,
        }),
      ];
      const before = await counts();
      for (const bytes of bad)
        expect(await failure(service.apply(admin, bytes))).toBeInstanceOf(ContentPackageError);
      expect(await counts()).toEqual(before);
    });
  });
});
