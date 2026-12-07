import { LEGAL_KINDS, LEGAL_SLUGS, type LegalKind } from "@ecom/shared";
import type { Db } from "../db-tx";
import type { SeedDb } from "../seed/base-seed";

/** Documentul unui tip, creat dacă lipsește (o instalare fără seed nu rămâne fără pagini legale). Fără text. */
export async function ensureLegalDocument(db: Db | SeedDb, kind: LegalKind): Promise<string> {
  await db.legalDocument.createMany({
    data: [{ kind, slug: LEGAL_SLUGS[kind] }],
    skipDuplicates: true,
  });
  const row = await db.legalDocument.findUniqueOrThrow({ where: { kind }, select: { id: true } });
  return row.id;
}

/** Seed: câte un document pe tip, fără nicio versiune. Idempotent și nedistructiv. */
export async function seedLegalDocuments(db: SeedDb): Promise<void> {
  for (const kind of LEGAL_KINDS) await ensureLegalDocument(db, kind);
}
