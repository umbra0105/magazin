/** Conținutul de pornire (pasul «Conținut»): ciornele paginilor legale și meniurile implicite, prin serviciile existente. */
import { LEGAL_KINDS } from "@ecom/shared/legal";
import type { AuditService } from "../audit/audit-service";
import { seedCmsDefaults } from "../cms/seed";
import type { LegalService } from "../legal/legal-service";
import type { SeedDb } from "../seed/base-seed";
import { INSTALLER_SUBJECT } from "./installer";

/** Ciornele lipsă ale paginilor legale (rămân nepublicate). O ciornă existentă nu se atinge. */
export async function generateLegalDrafts(legal: Pick<LegalService, "generate">): Promise<number> {
  let created = 0;
  for (const kind of LEGAL_KINDS) {
    try {
      await legal.generate(INSTALLER_SUBJECT, kind);
      created += 1;
    } catch (error) {
      if ((error as { code?: unknown }).code !== "LEGAL_DRAFT_EXISTS") throw error;
    }
  }
  return created;
}

/** Meniurile implicite (și pagina de start), doar pe cele care lipsesc. */
export async function createDefaultMenus(db: SeedDb, audit: AuditService): Promise<number> {
  const before = await db.menu.count();
  await seedCmsDefaults(db);
  const created = (await db.menu.count()) - before;
  if (created > 0) {
    await audit.record({
      actorId: null,
      actorLabel: INSTALLER_SUBJECT.email,
      action: "install.menus_created",
      entity: "menu",
      after: { created },
    });
  }
  return created;
}
