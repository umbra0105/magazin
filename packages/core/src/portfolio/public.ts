import type { Prisma } from "@ecom/db";
import type { StorageDriver } from "@ecom/integrations";
import { findRedirectTarget } from "../catalog/slug-redirect";
import { resolvePageImages, type PageImage } from "../cms/public-images";
import type { Db } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import {
  readEquipment,
  readGallery,
  readQuestions,
  readSteps,
  type PortfolioQuestion,
  type PortfolioStep,
} from "./content";
import { PORTFOLIO_TYPE_ORDER, PORTFOLIO_WORK_ORDER } from "./service";

/**
 * Cititorul PUBLIC al portofoliului (mini-faza `lucrari`). O singură condiție de vizibilitate, `PUBLIC`: o ciornă nu iese
 * de aici, nici în pagini, nici în liste, nici în harta sitului, nici prin redirecționări sau formularul de contact.
 * Flag-ul `portfolio` îl verifică apelantul.
 */
const PUBLIC = { status: "published" } as const;

export interface PublicWorkCard {
  id: string;
  slug: string;
  title: string;
  locality: string | null;
  type: { slug: string; name: string } | null;
  cover: { alt: string; image: PageImage } | null;
}

export interface PublicPhoto {
  alt: string;
  image: PageImage;
}

export interface PublicWork extends PublicWorkCard {
  /** ISO; trece prin cache-ul vitrinei. */
  publishedAt: string;
  updatedAt: string;
  gallery: PublicPhoto[];
  /** HTML-ul salvat; se re-curăță la afișare. */
  clientRequest: string | null;
  steps: PortfolioStep[];
  equipment: string[];
  duration: string | null;
  suitedFor: string | null;
  costFactors: string | null;
  maintenance: string | null;
  faq: PortfolioQuestion[];
  beforeAfter: { before: PublicPhoto; after: PublicPhoto } | null;
  /** Doar o pagină publicată. */
  servicePage: { slug: string; title: string } | null;
  ctaText: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  noindex: boolean;
}

export interface PublicWorkType {
  slug: string;
  name: string;
}

const CARD = {
  id: true,
  slug: true,
  title: true,
  locality: true,
  coverMediaId: true,
  coverAlt: true,
  type: { select: { slug: true, name: true } },
} satisfies Prisma.PortfolioWorkSelect;

type CardRow = Prisma.PortfolioWorkGetPayload<{ select: typeof CARD }>;

function card(row: CardRow, images: Readonly<Record<string, PageImage>>): PublicWorkCard {
  const image = row.coverMediaId ? images[row.coverMediaId] : undefined;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    locality: row.locality,
    type: row.type,
    cover: image ? { alt: row.coverAlt ?? row.title, image } : null,
  };
}

/** Plafon tehnic al listelor publice și al hărții sitului. */
const LIMIT = 500;

export async function listPublicWorks(
  db: Db,
  storage: StorageDriver,
  options: { typeSlug?: string; excludeId?: string; take?: number } = {},
): Promise<PublicWorkCard[]> {
  const rows = await db.portfolioWork.findMany({
    where: {
      ...PUBLIC,
      ...(options.typeSlug !== undefined && { type: { slug: options.typeSlug } }),
      ...(options.excludeId !== undefined && { id: { not: options.excludeId } }),
    },
    orderBy: PORTFOLIO_WORK_ORDER,
    take: options.take ?? LIMIT,
    select: CARD,
  });
  const images = await resolvePageImages(
    db,
    storage,
    rows.flatMap((row) => (row.coverMediaId ? [row.coverMediaId] : [])),
  );
  return rows.map((row) => card(row, images));
}

/**
 * Lucrările pentru previzualizarea din administrare: și ciornele, marcate. Cere `content.read`, verificat AICI; nu se
 * folosește în nicio pagină publică.
 */
export async function listPreviewWorks(
  db: Db,
  storage: StorageDriver,
  subject: PermissionSubject | null,
  options: { typeSlug?: string; take?: number } = {},
): Promise<(PublicWorkCard & { draft: boolean })[]> {
  assertCan(subject, "content.read");
  const rows = await db.portfolioWork.findMany({
    where: { ...(options.typeSlug !== undefined && { type: { slug: options.typeSlug } }) },
    orderBy: PORTFOLIO_WORK_ORDER,
    take: options.take ?? LIMIT,
    select: { ...CARD, status: true },
  });
  const images = await resolvePageImages(
    db,
    storage,
    rows.flatMap((row) => (row.coverMediaId ? [row.coverMediaId] : [])),
  );
  return rows.map((row) => ({ ...card(row, images), draft: row.status !== "published" }));
}

/** Tipurile cu cel puțin o lucrare publicată, în ordinea din admin (filtrul public). */
export function listPublicWorkTypes(db: Db): Promise<PublicWorkType[]> {
  return db.portfolioType.findMany({
    where: { works: { some: PUBLIC } },
    orderBy: PORTFOLIO_TYPE_ORDER,
    select: { slug: true, name: true },
  });
}

const FULL = {
  type: { select: { slug: true, name: true } },
  servicePage: { select: { status: true, publishedSlug: true, publishedTitle: true } },
} satisfies Prisma.PortfolioWorkInclude;

type FullRow = Prisma.PortfolioWorkGetPayload<{ include: typeof FULL }>;

export async function getPublicWork(
  db: Db,
  storage: StorageDriver,
  slug: string,
): Promise<PublicWork | null> {
  const row = await db.portfolioWork.findFirst({ where: { ...PUBLIC, slug }, include: FULL });
  return row ? fullWork(db, storage, row) : null;
}

/**
 * Previzualizarea din administrare a variantei salvate, ciornă sau publicată: aceeași formă ca pagina publică, dar cere
 * `content.read`, verificat AICI. Nu se folosește în nicio pagină publică.
 */
export async function getPreviewWork(
  db: Db,
  storage: StorageDriver,
  subject: PermissionSubject | null,
  id: string,
): Promise<(PublicWork & { status: string }) | null> {
  assertCan(subject, "content.read");
  const row = await db.portfolioWork.findUnique({ where: { id }, include: FULL });
  return row ? { ...(await fullWork(db, storage, row)), status: row.status } : null;
}

async function fullWork(db: Db, storage: StorageDriver, row: FullRow): Promise<PublicWork> {
  const gallery = readGallery(row.gallery);
  const images = await resolvePageImages(db, storage, [
    ...(row.coverMediaId ? [row.coverMediaId] : []),
    ...gallery.map((item) => item.mediaId),
    ...(row.beforeMediaId ? [row.beforeMediaId] : []),
    ...(row.afterMediaId ? [row.afterMediaId] : []),
  ]);
  const photo = (mediaId: string | null, alt: string | null): PublicPhoto | null => {
    const image = mediaId ? images[mediaId] : undefined;
    return image ? { alt: alt || row.title, image } : null;
  };
  const before = photo(row.beforeMediaId, row.beforeAlt);
  const after = photo(row.afterMediaId, row.afterAlt);
  const page = row.servicePage;
  return {
    ...card(row, images),
    publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    gallery: gallery.flatMap((item, index) => {
      const found = photo(item.mediaId, item.alt || `${row.title} (${index + 1})`);
      return found ? [found] : [];
    }),
    clientRequest: row.clientRequest,
    steps: readSteps(row.steps),
    equipment: readEquipment(row.equipment),
    duration: row.duration,
    suitedFor: row.suitedFor,
    costFactors: row.costFactors,
    maintenance: row.maintenance,
    faq: readQuestions(row.faq),
    beforeAfter: before && after ? { before, after } : null,
    servicePage:
      page && page.status === "published" && page.publishedSlug
        ? { slug: page.publishedSlug, title: page.publishedTitle ?? "" }
        : null,
    ctaText: row.ctaText,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    noindex: row.noindex,
  };
}

/** Titlul unei lucrări publicate, pentru mesajul precompletat din formularul de contact. */
export async function getPublicWorkTitle(db: Db, slug: string): Promise<string | null> {
  const row = await db.portfolioWork.findFirst({
    where: { ...PUBLIC, slug },
    select: { title: true },
  });
  return row?.title ?? null;
}

/** Adresa de azi a unei lucrări publicate care a avut cândva adresa `oldSlug`, sau `null`. */
export async function findPublicWorkRedirect(db: Db, oldSlug: string): Promise<string | null> {
  const id = await findRedirectTarget(db, "portfolio", oldSlug);
  if (!id) return null;
  const row = await db.portfolioWork.findFirst({
    where: { ...PUBLIC, id },
    select: { slug: true },
  });
  return row && row.slug !== oldSlug ? row.slug : null;
}

export function portfolioSitemapEntries(db: Db): Promise<{ slug: string; updatedAt: Date }[]> {
  return db.portfolioWork.findMany({
    where: { ...PUBLIC, noindex: false },
    orderBy: { slug: "asc" },
    take: LIMIT,
    select: { slug: true, updatedAt: true },
  });
}
