import { createHash } from "node:crypto";
import { ValidationError } from "@ecom/shared";
import type { AuditService } from "../../audit/audit-service";
import { DEFAULT_THEME_CONTENT, themeContentSchema } from "../../branding/theme-style";
import type { ThemeContent } from "../../branding/theme-style";
import type { Db } from "../../db-tx";
import { isMediaError } from "../../media/errors";
import { sanitizeFileName } from "../../media/file-name";
import type { ImageLimits } from "../../media/image";
import type { MediaService } from "../../media/media-service";
import { assertPortfolioWorkInput, type PortfolioService } from "../../portfolio/service";
import { assertCan, type PermissionSubject } from "../../rbac/can";
import { normalizeBlocks, parseStoredBlocks } from "../blocks/content";
import { HOME_PAGE_KEY, MENU_MAX_ITEMS, type MenuKey } from "../constants";
import { isSafeLink } from "../links";
import type { MenuItemView } from "../menu-read";
import type { MenuService } from "../menu-service";
import type { PageService } from "../page-service";
import { assertPageSlug } from "../page-slug";
import { canonicalJson } from "../page-support";
import type { PackageManifest, PackagePage, PackagePicture, PackageWork } from "./format";
import { ContentPackageError, readContentPackage, type ReadPackage } from "./read";

/**
 * Încărcarea unui pachet de conținut. Paginile și lucrările intră ciornă și nimic existent nu se suprascrie (o adresă care
 * există rămâne a magazinului); meniurile doar primesc elementele care lipsesc, iar logo-urile și textele temelor se scriu
 * doar peste valorile de pornire. A doua încărcare a aceluiași pachet nu mai creează nimic. Toate scrierile trec prin
 * serviciile obișnuite (aceleași validări, sanitizare și jurnal), iar pachetul se verifică întreg ÎNAINTE de prima scriere.
 */
export interface ContentPackageDeps {
  db: Db;
  audit: AuditService;
  pages: Pick<PageService, "create" | "saveDraft" | "createHome" | "delete">;
  works: Pick<PortfolioService, "create" | "save" | "createType" | "delete">;
  menus: Pick<MenuService, "list" | "save">;
  media: Pick<MediaService, "upload">;
  imageLimits: () => Promise<ImageLimits>;
  themeContent: () => Promise<ThemeContent>;
  saveThemeContent: (value: ThemeContent, subject: PermissionSubject) => Promise<void>;
  portfolioEnabled: () => Promise<boolean>;
  /** Doar în teste: pauza dintre reîncercările unei imagini cât serverul decodează altele. */
  wait?: (ms: number) => Promise<void>;
}

export interface PackagePlan {
  name: string;
  pages: {
    title: string;
    slug: string;
    home: boolean;
    action: "create" | "home-draft" | "keep";
  }[];
  works: { title: string; slug: string; action: "create" | "keep" }[];
  workTypes: { name: string; action: "create" | "keep" }[];
  menus: { key: MenuKey; add: string[] }[];
  /** Câmpurile temei care se completează. */
  theme: string[];
  images: { total: number; upload: number };
  /** Funcția «Lucrări» e oprită: lucrările intră în administrare, dar nu se vor vedea până o pornești. */
  portfolioOff: boolean;
}

type Data = Record<string, unknown>;
const PLACEHOLDER_MEDIA = "pachetverificare";
const MEDIA_BUSY_TRIES = 40;

const isRecord = (value: unknown): value is Data =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const sha256 = (value: Uint8Array | string): string =>
  createHash("sha256").update(value).digest("hex");

const same = (a: string, b: string): boolean =>
  a.trim().toLocaleLowerCase("ro") === b.trim().toLocaleLowerCase("ro");

const invalid = (where: string, message: string): never => {
  throw new ContentPackageError("Pachetul are conținut care nu se poate încărca.", [
    `${where}: ${message}`,
  ]);
};

/**
 * Înlocuiește referințele din datele unui bloc: `{ media, alt }` devine imaginea din bibliotecă, iar `workType: "@cheie"`
 * devine adresa tipului. Un pachet nu poate numi direct fișiere din biblioteca magazinului.
 */
function resolveData(
  value: unknown,
  media: (key: string) => string,
  workType: (key: string) => string,
): unknown {
  if (Array.isArray(value)) return value.map((entry) => resolveData(entry, media, workType));
  if (!isRecord(value)) return value;
  if (Object.hasOwn(value, "mediaId")) invalid("blocks", "«mediaId» nu este permis în pachet.");
  const names = Object.keys(value);
  if (names.length === 2 && typeof value["media"] === "string" && typeof value["alt"] === "string")
    return { mediaId: media(value["media"]), alt: value["alt"] };
  return Object.fromEntries(
    Object.entries(value).map(([name, entry]) => [
      name,
      name === "workType" && typeof entry === "string" && entry.startsWith("@")
        ? workType(entry.slice(1))
        : resolveData(entry, media, workType),
    ]),
  );
}

function pageBlocks(
  page: PackagePage,
  media: (key: string) => string,
  workType: (key: string) => string,
) {
  return page.blocks.map((block, index) => ({
    id: `pachet${index + 1}`,
    type: block.type,
    data: resolveData(block.data, media, workType),
    ...(block.hidden && { hidden: true }),
    ...(block.style && { style: block.style }),
  }));
}

function workInput(
  work: PackageWork,
  refs: {
    media: (key: string) => string;
    type: (key: string) => string;
    page: (key: string) => string;
  },
) {
  const picture = (value: PackagePicture | null) =>
    value ? { mediaId: refs.media(value.media), alt: value.alt.slice(0, 160) } : null;
  const cover = picture(work.cover);
  const before = picture(work.before);
  const after = picture(work.after);
  return {
    title: work.title,
    slug: work.slug,
    typeId: work.type ? refs.type(work.type) : null,
    locality: work.locality,
    coverMediaId: cover?.mediaId ?? null,
    coverAlt: cover?.alt ?? "",
    gallery: work.gallery.map((item) => picture(item) as { mediaId: string; alt: string }),
    clientRequest: work.clientRequest,
    steps: work.steps,
    equipment: work.equipment,
    duration: work.duration,
    suitedFor: work.suitedFor,
    costFactors: work.costFactors,
    maintenance: work.maintenance,
    faq: work.faq,
    beforeMediaId: before?.mediaId ?? null,
    beforeAlt: before?.alt ?? "",
    afterMediaId: after?.mediaId ?? null,
    afterAlt: after?.alt ?? "",
    servicePageId: work.servicePage ? refs.page(work.servicePage) : null,
    ctaText: work.ctaText,
    seoTitle: work.seoTitle,
    seoDescription: work.seoDescription,
    noindex: false,
  };
}

/** Cheile și textele alternative ale imaginilor unui bloc sau ale unei lucrări. */
function pictures(value: unknown, out: Map<string, string>): void {
  if (Array.isArray(value)) value.forEach((entry) => pictures(entry, out));
  else if (isRecord(value)) {
    const { media, alt } = value;
    if (typeof media === "string") {
      if (!out.get(media)) out.set(media, typeof alt === "string" ? alt : "");
    } else Object.values(value).forEach((entry) => pictures(entry, out));
  }
}

function unique(values: readonly string[], where: string): void {
  if (new Set(values).size !== values.length) invalid(where, "o cheie sau o adresă se repetă.");
}

/** Tot ce se poate verifica fără bază de date: referințe, adrese, blocuri, lucrări și meniuri. */
async function verify({ manifest, files }: ReadPackage, limits: ImageLimits): Promise<void> {
  const mediaKeys = new Set(manifest.media.map((entry) => entry.key));
  const pageKeys = new Set(manifest.pages.map((page) => page.key));
  const typeKeys = new Set(manifest.workTypes.map((type) => type.key));
  unique(
    manifest.media.map((entry) => entry.key),
    "media",
  );
  unique(
    manifest.pages.map((page) => page.key),
    "pages",
  );
  unique(
    manifest.pages.filter((page) => !page.home).map((page) => page.slug),
    "pages",
  );
  unique(
    manifest.pages.flatMap((page) => (page.placement ? [page.placement] : [])),
    "pages",
  );
  unique(
    manifest.works.map((work) => work.slug),
    "works",
  );
  unique(
    manifest.workTypes.map((type) => type.key),
    "workTypes",
  );
  if (manifest.pages.filter((page) => page.home).length > 1)
    invalid("pages", "o singură pagină de start.");

  const { fileTypeFromBuffer } = await import("file-type");
  for (const entry of manifest.media) {
    const bytes = files.get(entry.file);
    if (!bytes) invalid(entry.file, "fișierul lipsește din arhivă.");
    else {
      const mime = (await fileTypeFromBuffer(bytes))?.mime;
      if (!mime || !(limits.allowedMimeTypes as readonly string[]).includes(mime))
        invalid(entry.file, "nu este o imagine de un tip permis.");
    }
  }

  const media = (key: string) => {
    if (!mediaKeys.has(key)) invalid("media", `imaginea «${key}» nu există în pachet.`);
    return PLACEHOLDER_MEDIA;
  };
  const type = (key: string) => {
    if (!typeKeys.has(key)) invalid("workTypes", `tipul «${key}» nu există în pachet.`);
    return "tip";
  };
  const page = (key: string) => {
    const found = manifest.pages.find((candidate) => candidate.key === key);
    if (!found || found.home) invalid("pages", `pagina «${key}» nu există în pachet.`);
    return "pagina";
  };

  for (const one of manifest.pages) {
    const where = `pagina «${one.title}»`;
    if (one.title.trim() === "") invalid("pages", "o pagină nu are titlu.");
    if (one.home && one.placement) invalid(where, "pagina de start nu se poate muta.");
    try {
      if (!one.home) assertPageSlug(one.slug);
      normalizeBlocks(pageBlocks(one, media, type));
    } catch (error) {
      rethrow(where, error);
    }
  }
  for (const work of manifest.works) {
    const where = `lucrarea «${work.title}»`;
    if ((work.before === null) !== (work.after === null))
      invalid(where, "«înainte» și «după» merg împreună.");
    try {
      assertPortfolioWorkInput(workInput(work, { media, type, page }));
    } catch (error) {
      rethrow(where, error);
    }
  }
  for (const items of Object.values(manifest.menus)) {
    for (const item of items) {
      if (item.label.trim() === "") invalid("menus", "un element de meniu nu are text.");
      if ("page" in item) {
        if (!pageKeys.has(item.page)) invalid("menus", `pagina «${item.page}» nu există.`);
      } else if (!isSafeLink(item.url)) invalid("menus", `adresă nepermisă la «${item.label}».`);
    }
  }
  const { logo, logoOnDark, ...texts } = manifest.theme;
  if (logo) media(logo);
  if (logoOnDark) media(logoOnDark);
  const merged = themeContentSchema.safeParse({ ...DEFAULT_THEME_CONTENT, ...texts });
  if (!merged.success) invalid("theme", merged.error.issues[0]?.message ?? "valoare invalidă.");
}

/** O eroare de validare a serviciilor devine o problemă a pachetului, cu locul ei. */
function rethrow(where: string, error: unknown): never {
  if (error instanceof ContentPackageError) throw error;
  const details = (error as { details?: unknown }).details;
  const issues = isRecord(details) ? details["issues"] : details;
  const lines = Array.isArray(issues)
    ? (issues as { path?: string; message?: string }[])
        .slice(0, 5)
        .map((issue) => `${where}, ${issue.path ?? ""}: ${issue.message ?? ""}`)
    : [`${where}: ${error instanceof Error ? error.message : "conținut invalid."}`];
  throw new ContentPackageError("Pachetul are conținut care nu se poate încărca.", lines);
}

interface Existing {
  plan: PackagePlan;
  pageIds: Map<string, string>;
  typeIds: Map<string, string>;
  menus: { key: MenuKey; current: MenuItemView[]; add: PackageManifest["menus"][MenuKey] }[];
  themeValues: Partial<ThemeContent>;
  themeLogos: { field: "logoMediaId" | "logoOnDarkMediaId"; media: string }[];
  homeId: string | null;
  homeCreate: PackagePage | null;
  /** cheia imaginii → textul alternativ, doar pentru ce se creează */
  wanted: Map<string, string>;
  hashes: Map<string, string>;
  reused: Map<string, string>;
}

const saveItem = (item: MenuItemView): Data => ({
  label: item.label,
  linkType: item.linkType,
  targetId: item.targetId,
  url: item.url,
  openInNewTab: item.openInNewTab,
  hidden: item.hidden,
  children: item.children.map(saveItem),
});

export class ContentPackageService {
  constructor(private readonly deps: ContentPackageDeps) {}

  private assertAllowed(subject: PermissionSubject | null): asserts subject is PermissionSubject {
    assertCan(subject, "content.write");
    assertCan(subject, "media.write");
    assertCan(subject, "settings.write");
  }

  /** Ce s-ar întâmpla, fără nicio scriere. */
  async plan(subject: PermissionSubject | null, bytes: Uint8Array): Promise<PackagePlan> {
    this.assertAllowed(subject);
    const read = readContentPackage(bytes);
    await verify(read, await this.deps.imageLimits());
    return (await this.inspect(subject, read)).plan;
  }

  async apply(subject: PermissionSubject | null, bytes: Uint8Array): Promise<PackagePlan> {
    this.assertAllowed(subject);
    const read = readContentPackage(bytes);
    const limits = await this.deps.imageLimits();
    await verify(read, limits);
    const found = await this.inspect(subject, read);
    const { manifest } = read;
    const { plan } = found;

    const mediaIds = await this.uploadImages(subject, read, found, limits);
    const media = (key: string) =>
      mediaIds.get(key) ?? invalid("media", `imaginea «${key}» nu a putut fi încărcată.`);

    const types = new Map<string, { id: string; slug: string }>();
    for (const type of manifest.workTypes) {
      const id =
        found.typeIds.get(type.key) ??
        (await this.deps.works.createType(subject, { name: type.name })).id;
      const row = await this.deps.db.portfolioType.findUniqueOrThrow({
        where: { id },
        select: { id: true, slug: true },
      });
      types.set(type.key, row);
    }
    const typeRow = (key: string) =>
      types.get(key) ?? invalid("workTypes", `tipul «${key}» nu există.`);

    const pageIds = new Map(found.pageIds);
    const blocksOf = (page: PackagePage) => pageBlocks(page, media, (key) => typeRow(key).slug);
    for (const [index, page] of manifest.pages.entries()) {
      if (plan.pages[index]?.action !== "create") continue;
      const { id } = await this.deps.pages.create(subject, { title: page.title, slug: page.slug });
      try {
        await this.deps.pages.saveDraft(subject, id, {
          title: page.title,
          slug: page.slug,
          seoTitle: page.seoTitle,
          seoDescription: page.seoDescription,
          noindex: page.noindex,
          placement: page.placement,
          blocks: blocksOf(page),
        });
      } catch (error) {
        await this.deps.pages.delete(subject, id);
        throw error;
      }
      pageIds.set(page.key, id);
    }

    if (found.homeCreate) {
      const home = found.homeCreate;
      const id = found.homeId ?? (await this.deps.pages.createHome(subject)).id;
      const row = await this.deps.db.page.findUniqueOrThrow({ where: { id } });
      await this.deps.pages.saveDraft(subject, id, {
        title: row.title,
        seoTitle: home.seoTitle || (row.seoTitle ?? ""),
        seoDescription: home.seoDescription || (row.seoDescription ?? ""),
        noindex: row.noindex,
        blocks: blocksOf(home),
      });
      pageIds.set(home.key, id);
    }

    // o lucrare nouă trece în fața celor dinainte: se creează de la coadă, ca lista să urmeze ordinea din pachet
    for (const [index, work] of [...manifest.works.entries()].reverse()) {
      if (plan.works[index]?.action !== "create") continue;
      const { id } = await this.deps.works.create(subject, { title: work.title, slug: work.slug });
      try {
        await this.deps.works.save(
          subject,
          id,
          workInput(work, {
            media,
            type: (key) => typeRow(key).id,
            page: (key) =>
              pageIds.get(key) ?? invalid("pages", `pagina «${key}» nu a putut fi găsită.`),
          }),
        );
      } catch (error) {
        await this.deps.works.delete(subject, id);
        throw error;
      }
    }

    for (const menu of found.menus) {
      const added: Data[] = [];
      for (const item of menu.add ?? []) {
        const base = { label: item.label, openInNewTab: false, children: [] };
        if ("url" in item) added.push({ ...base, linkType: "url", url: item.url });
        else {
          const targetId = pageIds.get(item.page);
          if (targetId) added.push({ ...base, linkType: "page", targetId });
        }
      }
      if (added.length > 0)
        await this.deps.menus.save(subject, menu.key, [...menu.current.map(saveItem), ...added]);
    }

    if (plan.theme.length > 0) {
      const values: ThemeContent = { ...(await this.deps.themeContent()), ...found.themeValues };
      for (const logo of found.themeLogos) values[logo.field] = media(logo.media);
      await this.deps.saveThemeContent(themeContentSchema.parse(values), subject);
    }

    await this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action: "cms.package.apply",
      entity: "content_package",
      entityId: sha256(bytes).slice(0, 32),
      outcome: "success",
      after: {
        pages: plan.pages.filter((page) => page.action !== "keep").length,
        works: plan.works.filter((work) => work.action === "create").length,
        menuItems: plan.menus.reduce((sum, menu) => sum + menu.add.length, 0),
        images: plan.images.upload,
        themeFields: plan.theme,
      },
    });
    return plan;
  }

  private async inspect(subject: PermissionSubject, read: ReadPackage): Promise<Existing> {
    const { db } = this.deps;
    const { manifest, files } = read;
    const wanted = new Map<string, string>();
    const pageIds = new Map<string, string>();
    let homeId: string | null = null;
    let homeCreate: PackagePage | null = null;

    const pages: PackagePlan["pages"] = [];
    for (const page of manifest.pages) {
      let action: PackagePlan["pages"][number]["action"];
      if (page.home) {
        const row = await db.page.findUnique({ where: { key: HOME_PAGE_KEY } });
        homeId = row?.id ?? null;
        // ciorna paginii de start se înlocuiește doar dacă nu are modificări nepublicate
        const untouched =
          !row ||
          (row.status === "published" &&
            canonicalJson(parseStoredBlocks(row.draftContent).blocks) ===
              canonicalJson(parseStoredBlocks(row.publishedContent).blocks));
        action = untouched ? "home-draft" : "keep";
        if (untouched) homeCreate = page;
        if (row) pageIds.set(page.key, row.id);
      } else {
        const or = [
          { slug: page.slug },
          { publishedSlug: page.slug },
          ...(page.placement
            ? [{ placement: page.placement }, { publishedPlacement: page.placement }]
            : []),
        ];
        const row = await db.page.findFirst({ where: { OR: or }, select: { id: true } });
        if (row) pageIds.set(page.key, row.id);
        action = row ? "keep" : "create";
      }
      pages.push({ title: page.title, slug: page.slug, home: page.home, action });
      if (action !== "keep") pictures(page.blocks, wanted);
    }

    const typeIds = new Map<string, string>();
    const workTypes: PackagePlan["workTypes"] = [];
    for (const type of manifest.workTypes) {
      const row = await db.portfolioType.findFirst({
        where: { name: { equals: type.name.trim(), mode: "insensitive" } },
        select: { id: true },
      });
      if (row) typeIds.set(type.key, row.id);
      workTypes.push({ name: type.name, action: row ? "keep" : "create" });
    }

    const works: PackagePlan["works"] = [];
    for (const work of manifest.works) {
      const row = await db.portfolioWork.findUnique({
        where: { slug: work.slug },
        select: { id: true },
      });
      works.push({ title: work.title, slug: work.slug, action: row ? "keep" : "create" });
      if (!row) pictures([work.cover, work.gallery, work.before, work.after], wanted);
    }

    const current = await this.deps.menus.list(subject);
    const menus: Existing["menus"] = [];
    for (const [key, items] of Object.entries(manifest.menus) as [
      MenuKey,
      NonNullable<PackageManifest["menus"][MenuKey]>,
    ][]) {
      const existing = current.find((menu) => menu.key === key)?.items ?? [];
      const all = existing.flatMap((item) => [item, ...item.children]);
      const add = items.filter((item) => {
        const target = "page" in item ? pageIds.get(item.page) : undefined;
        return !all.some(
          (entry) =>
            same(entry.label, item.label) ||
            ("url" in item ? entry.url === item.url : target && entry.targetId === target),
        );
      });
      // ce nu mai încape în meniu nu se adaugă (altfel salvarea ar eșua după ce paginile au fost create)
      menus.push({
        key,
        current: existing,
        add: add.slice(0, Math.max(0, MENU_MAX_ITEMS - all.length)),
      });
    }

    const saved = await this.deps.themeContent();
    const themeValues: Partial<ThemeContent> = {};
    const themeLogos: Existing["themeLogos"] = [];
    const { logo, logoOnDark, ...texts } = manifest.theme;
    for (const [name, value] of Object.entries(texts) as [keyof typeof texts, string][]) {
      if (saved[name] === DEFAULT_THEME_CONTENT[name] && value !== saved[name])
        themeValues[name] = value;
    }
    for (const [field, key] of [
      ["logoMediaId", logo],
      ["logoOnDarkMediaId", logoOnDark],
    ] as const) {
      if (!key || saved[field] !== null) continue;
      themeLogos.push({ field, media: key });
      if (!wanted.has(key)) wanted.set(key, "");
    }

    const hashes = new Map<string, string>();
    for (const entry of manifest.media) {
      const bytes = files.get(entry.file);
      if (bytes && wanted.has(entry.key))
        hashes.set(entry.key, sha256(`content-package:${sha256(bytes)}`));
    }
    const rows = await db.media.findMany({
      where: { sourceHash: { in: [...hashes.values()] } },
      select: { id: true, sourceHash: true },
    });
    const reused = new Map<string, string>();
    for (const [key, hash] of hashes) {
      const row = rows.find((candidate) => candidate.sourceHash === hash);
      if (row) reused.set(key, row.id);
    }
    const distinct = new Set(
      [...hashes].filter(([key]) => !reused.has(key)).map(([, hash]) => hash),
    );

    return {
      plan: {
        name: manifest.name,
        pages,
        works,
        workTypes,
        menus: menus.map((menu) => ({
          key: menu.key,
          add: (menu.add ?? []).map((item) => item.label),
        })),
        theme: [...themeLogos.map((entry) => entry.field), ...Object.keys(themeValues)],
        images: { total: manifest.media.length, upload: distinct.size },
        portfolioOff: manifest.works.length > 0 ? !(await this.deps.portfolioEnabled()) : false,
      },
      pageIds,
      typeIds,
      menus,
      themeValues,
      themeLogos,
      homeId,
      homeCreate,
      wanted,
      hashes,
      reused,
    };
  }

  private async uploadImages(
    subject: PermissionSubject,
    { manifest, files }: ReadPackage,
    found: Existing,
    limits: ImageLimits,
  ): Promise<Map<string, string>> {
    const ids = new Map(found.reused);
    const byHash = new Map<string, string>();
    for (const entry of manifest.media) {
      const hash = found.hashes.get(entry.key);
      const bytes = files.get(entry.file);
      if (!hash || !bytes || ids.has(entry.key)) continue;
      let id = byHash.get(hash);
      if (!id) {
        id = await this.upload(subject, entry.file, bytes, found.wanted.get(entry.key), {
          hash,
          limits,
        });
        byHash.set(hash, id);
      }
      ids.set(entry.key, id);
    }
    return ids;
  }

  private async upload(
    subject: PermissionSubject,
    file: string,
    bytes: Uint8Array,
    alt: string | undefined,
    { hash, limits }: { hash: string; limits: ImageLimits },
  ): Promise<string> {
    const wait =
      this.deps.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
    for (let attempt = 1; ; attempt += 1) {
      try {
        const media = await this.deps.media.upload({
          bytes: Buffer.from(bytes),
          originalName: sanitizeFileName(file.slice("media/".length)),
          alt: alt ?? "",
          uploadedById: subject.userId,
          sourceHash: hash,
          limits,
        });
        return media.id;
      } catch (error) {
        if (isMediaError(error) && error.code === "MEDIA_BUSY" && attempt < MEDIA_BUSY_TRIES) {
          await wait(500);
          continue;
        }
        if (isMediaError(error) || error instanceof ValidationError)
          invalid(file, (error as Error).message);
        throw error;
      }
    }
  }
}
