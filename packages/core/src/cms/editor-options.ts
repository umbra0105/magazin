import type { Db } from "../db-tx";

/** Listele de alegere ale editorului de pagini: doar nume și identificatori publici, fără prețuri sau costuri. */
export interface PageEditorOptions {
  categories: { id: string; name: string; depth: number }[];
  brands: { id: string; name: string }[];
  collections: { id: string; name: string }[];
  /** Tipurile de lucrări (portofoliu), pentru secțiunile care arată lucrări. */
  workTypes: { slug: string; name: string }[];
}

const LIMIT = 500;

export async function readEditorOptions(db: Db): Promise<PageEditorOptions> {
  const [categories, brands, collections, workTypes] = await Promise.all([
    db.category.findMany({
      select: { id: true, name: true, depth: true },
      orderBy: { path: "asc" },
      take: LIMIT,
    }),
    db.brand.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" }, take: LIMIT }),
    db.collection.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
      take: LIMIT,
    }),
    db.portfolioType.findMany({
      select: { slug: true, name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      take: LIMIT,
    }),
  ]);
  return { categories, brands, collections, workTypes };
}
