import { CATEGORY_URL_PREFIX } from "../storefront/menu";
import type { Db } from "../db-tx";
import { readVoucherSettings } from "../vouchers/voucher-settings";
import { HOME_PAGE_KEY, PLACEMENT_PATHS, placementOf, type MenuLinkType } from "./constants";

/**
 * Țintele elementelor de meniu: o singură rezolvare, folosită de vitrină (arată doar ce e vizibil) și de admin (marchează
 * «țintă lipsă»). Citește doar câmpuri publice (nume și adresă); niciun preț, niciun cost.
 */

export interface TargetRef {
  linkType: MenuLinkType;
  targetId: string;
}

export interface TargetInfo {
  /** Numele de azi al țintei (pentru admin). */
  label: string;
  /** Adresa din vitrină; `null` când ținta există, dar nu se vede (pagină nepublicată, produs inactiv). */
  href: string | null;
}

export const targetKey = (ref: TargetRef): string => `${ref.linkType}:${ref.targetId}`;

/** Țintele care EXISTĂ (vizibile sau nu), după cheie; cele șterse lipsesc. */
export async function resolveTargets(
  db: Db,
  refs: readonly TargetRef[],
): Promise<Map<string, TargetInfo>> {
  const out = new Map<string, TargetInfo>();
  const idsOf = (type: MenuLinkType) => [
    ...new Set(refs.filter((r) => r.linkType === type).map((r) => r.targetId)),
  ];
  const put = (linkType: MenuLinkType, targetId: string, info: TargetInfo) =>
    out.set(targetKey({ linkType, targetId }), info);

  const pageIds = idsOf("page");
  if (pageIds.length > 0) {
    const rows = await db.page.findMany({
      where: { id: { in: pageIds } },
      select: {
        id: true,
        key: true,
        title: true,
        status: true,
        publishedSlug: true,
        publishedPlacement: true,
      },
    });
    for (const row of rows) {
      const live = row.status === "published";
      const placement = placementOf(row.publishedPlacement);
      const path =
        row.key === HOME_PAGE_KEY
          ? "/"
          : placement
            ? PLACEMENT_PATHS[placement]
            : row.publishedSlug
              ? `/${row.publishedSlug}`
              : null;
      put("page", row.id, { label: row.title, href: live ? path : null });
    }
  }
  const categoryIds = idsOf("category");
  if (categoryIds.length > 0) {
    const rows = await db.category.findMany({
      where: { id: { in: categoryIds } },
      select: { id: true, name: true, path: true },
    });
    for (const row of rows)
      put("category", row.id, { label: row.name, href: `${CATEGORY_URL_PREFIX}${row.path}` });
  }
  const collectionIds = idsOf("collection");
  if (collectionIds.length > 0) {
    const rows = await db.collection.findMany({
      where: { id: { in: collectionIds } },
      select: { id: true, name: true, slug: true },
    });
    for (const row of rows)
      put("collection", row.id, { label: row.name, href: `/colectie/${row.slug}` });
  }
  const brandIds = idsOf("brand");
  if (brandIds.length > 0) {
    const rows = await db.brand.findMany({
      where: { id: { in: brandIds } },
      select: { id: true, name: true, slug: true },
    });
    for (const row of rows) put("brand", row.id, { label: row.name, href: `/brand/${row.slug}` });
  }
  const productIds = idsOf("product");
  if (productIds.length > 0) {
    const rows = await db.product.findMany({
      where: { id: { in: productIds }, deletedAt: null },
      select: { id: true, title: true, slug: true, status: true, isGiftVoucher: true },
    });
    // pagina produsului «Voucher cadou» există doar cât voucherele se pot vinde
    const gifts = rows.some((row) => row.isGiftVoucher)
      ? (await readVoucherSettings(db)).sellable
      : false;
    for (const row of rows) {
      const live = row.status === "active" && (!row.isGiftVoucher || gifts);
      put("product", row.id, { label: row.title, href: live ? `/produs/${row.slug}` : null });
    }
  }
  const postIds = idsOf("blogPost");
  const blogCategoryIds = idsOf("blogCategory");
  if (postIds.length > 0 || blogCategoryIds.length > 0) {
    const on = await blogEnabled(db);
    if (postIds.length > 0) {
      const rows = await db.blogPost.findMany({
        where: { id: { in: postIds } },
        select: { id: true, title: true, slug: true, status: true, publishAt: true },
      });
      const now = Date.now();
      for (const row of rows) {
        const live =
          row.status === "published" ||
          (row.status === "scheduled" && row.publishAt !== null && row.publishAt.getTime() <= now);
        put("blogPost", row.id, {
          label: row.title,
          href: on && live ? `/blog/${row.slug}` : null,
        });
      }
    }
    if (blogCategoryIds.length > 0) {
      const rows = await db.blogCategory.findMany({
        where: { id: { in: blogCategoryIds } },
        select: { id: true, name: true, slug: true },
      });
      for (const row of rows) {
        put("blogCategory", row.id, {
          label: row.name,
          href: on ? `/blog/categorie/${row.slug}` : null,
        });
      }
    }
  }
  return out;
}

/** Steagul `blog`, citit din bază: cu el oprit, nicio legătură spre blog nu se desenează. */
async function blogEnabled(db: Db): Promise<boolean> {
  const row = await db.featureFlag.findUnique({
    where: { key: "blog" },
    select: { enabled: true },
  });
  return row?.enabled === true;
}

export interface TargetOption {
  id: string;
  label: string;
  /** Adresa sau starea, ca două ținte cu același nume să se deosebească. */
  detail: string;
}

const SEARCH_LIMIT = 20;

/** Lista de căutare a editorului de meniuri. */
export async function searchTargetOptions(
  db: Db,
  linkType: Exclude<MenuLinkType, "url">,
  query: string,
): Promise<TargetOption[]> {
  const q = query.trim().slice(0, 120);
  const match = (field: string) =>
    q === "" ? {} : { [field]: { contains: q, mode: "insensitive" as const } };
  const take = SEARCH_LIMIT;
  switch (linkType) {
    case "page": {
      const rows = await db.page.findMany({
        where: match("title"),
        orderBy: [{ title: "asc" }, { id: "asc" }],
        take,
        select: { id: true, key: true, title: true, slug: true, status: true },
      });
      return rows.map((row) => ({
        id: row.id,
        label: row.title,
        detail: `${row.key === HOME_PAGE_KEY ? "/" : `/${row.slug}`}${row.status === "published" ? "" : " (nepublicată)"}`,
      }));
    }
    case "category": {
      const rows = await db.category.findMany({
        where: match("name"),
        orderBy: [{ path: "asc" }],
        take,
        select: { id: true, name: true, path: true },
      });
      return rows.map((row) => ({
        id: row.id,
        label: row.name,
        detail: `${CATEGORY_URL_PREFIX}${row.path}`,
      }));
    }
    case "collection": {
      const rows = await db.collection.findMany({
        where: match("name"),
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take,
        select: { id: true, name: true, slug: true },
      });
      return rows.map((row) => ({ id: row.id, label: row.name, detail: `/colectie/${row.slug}` }));
    }
    case "brand": {
      const rows = await db.brand.findMany({
        where: match("name"),
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take,
        select: { id: true, name: true, slug: true },
      });
      return rows.map((row) => ({ id: row.id, label: row.name, detail: `/brand/${row.slug}` }));
    }
    case "blogPost": {
      if (!(await blogEnabled(db))) return [];
      const rows = await db.blogPost.findMany({
        where: {
          ...match("title"),
          OR: [{ status: "published" }, { status: "scheduled", publishAt: { lte: new Date() } }],
        },
        orderBy: [{ title: "asc" }, { id: "asc" }],
        take,
        select: { id: true, title: true, slug: true },
      });
      return rows.map((row) => ({ id: row.id, label: row.title, detail: `/blog/${row.slug}` }));
    }
    case "blogCategory": {
      if (!(await blogEnabled(db))) return [];
      const rows = await db.blogCategory.findMany({
        where: match("name"),
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take,
        select: { id: true, name: true, slug: true },
      });
      return rows.map((row) => ({
        id: row.id,
        label: row.name,
        detail: `/blog/categorie/${row.slug}`,
      }));
    }
    case "product": {
      const rows = await db.product.findMany({
        where: { deletedAt: null, ...match("title") },
        orderBy: [{ title: "asc" }, { id: "asc" }],
        take,
        select: { id: true, title: true, slug: true, status: true },
      });
      return rows.map((row) => ({
        id: row.id,
        label: row.title,
        detail: `/produs/${row.slug}${row.status === "active" ? "" : " (inactiv)"}`,
      }));
    }
  }
}
