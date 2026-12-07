import { LEGAL_KINDS, type LegalKind } from "@ecom/shared";
import type { Db } from "../db-tx";

/**
 * Cititorul PUBLIC al paginilor legale (Faza 16d). Vede DOAR versiunile publicate: o ciornă, chiar revizuită, nu iese
 * niciodată de aici. Nu cere permisiuni și nu întoarce nimic despre cine a revizuit, notă sau generator.
 */

export interface PublishedLegal {
  kind: LegalKind;
  versionNumber: number;
  title: string;
  /** Textul salvat; se re-curăță la afișare. */
  contentHtml: string;
  effectiveFrom: Date;
}

export interface PublishedLegalVersion {
  kind: LegalKind;
  versionNumber: number;
  title: string;
  publishedAt: Date;
}

export async function readPublishedLegal(db: Db, kind: LegalKind): Promise<PublishedLegal | null> {
  const row = await db.legalDocumentVersion.findFirst({
    where: { status: "published", document: { kind } },
    select: { versionNumber: true, title: true, contentHtml: true, effectiveFrom: true },
  });
  if (!row?.effectiveFrom) return null;
  return {
    kind,
    versionNumber: row.versionNumber,
    title: row.title,
    contentHtml: row.contentHtml,
    effectiveFrom: row.effectiveFrom,
  };
}

/** Versiunile publicate, în ordinea tipurilor: pentru subsol, sitemap, bannerul de cookie-uri și consimțământ. */
export async function readPublishedLegalVersions(db: Db): Promise<PublishedLegalVersion[]> {
  const rows = await db.legalDocumentVersion.findMany({
    where: { status: "published" },
    select: {
      versionNumber: true,
      title: true,
      publishedAt: true,
      document: { select: { kind: true } },
    },
  });
  return LEGAL_KINDS.flatMap((kind) => {
    const row = rows.find((candidate) => candidate.document.kind === kind);
    return row?.publishedAt
      ? [{ kind, versionNumber: row.versionNumber, title: row.title, publishedAt: row.publishedAt }]
      : [];
  });
}
