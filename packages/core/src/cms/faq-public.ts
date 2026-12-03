import type { Db } from "../db-tx";

/**
 * Întrebările frecvente pentru vitrină (Faza 16c): DOAR cele publicate, pe categorii în ordinea din admin, cele fără
 * categorie la urmă; o categorie fără întrebări publicate lipsește.
 */
export interface PublicFaqGroup {
  /** `null` = fără categorie. */
  id: string | null;
  name: string | null;
  /** `answer` e HTML-ul salvat; se re-curăță la afișare. */
  items: { id: string; question: string; answer: string }[];
}

/** Plafon tehnic al paginii. */
const LIMIT = 500;

export async function readPublicFaq(db: Db): Promise<PublicFaqGroup[]> {
  const [categories, rows] = await Promise.all([
    db.faqCategory.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
      select: { id: true, name: true },
    }),
    db.faq.findMany({
      where: { status: "published" },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      take: LIMIT,
      select: { id: true, categoryId: true, question: true, answer: true },
    }),
  ]);
  return [...categories, { id: null, name: null }].flatMap((category) => {
    const items = rows
      .filter((row) => row.categoryId === category.id)
      .map(({ id, question, answer }) => ({ id, question, answer }));
    return items.length === 0 ? [] : [{ id: category.id, name: category.name, items }];
  });
}
