import type { LegalKind } from "@ecom/shared";
import { AuditService } from "../audit/audit-service";
import { LegalService } from "../legal/legal-service";
import { roleSubject } from "./cms-fixtures";
import { MemoryAudit } from "./memory-audit";
import type { TestTx } from "./rollback";

/**
 * Publică o versiune nouă a unui tip prin serviciul REAL (ciornă, text, «revizuit juridic», publicare), în tranzacția
 * testului. Documentele celor șase tipuri trebuie să existe (`runBaseSeed`), iar versiunile vechi se golesc de apelant.
 * Întoarce numărul versiunii publicate și textul ei.
 */
export async function publishLegalForTest(
  tx: TestTx,
  kind: LegalKind,
  now: () => Date,
): Promise<{ id: string; versionNumber: number; content: string }> {
  const service = new LegalService({ db: tx, audit: new AuditService(new MemoryAudit()), now });
  const owner = roleSubject("owner");
  const draft = await service.createDraft(owner, kind);
  const content = `<p>Textul de probă ${kind}, versiunea ${draft.versionNumber}.</p>`;
  const saved = await service.saveDraft(owner, draft.id, {
    title: `Titlu ${kind}`,
    content,
    expectedRevision: draft.revision,
  });
  await service.markReviewed(owner, draft.id, {
    note: "Av. Probă",
    expectedRevision: saved.revision,
  });
  await service.publish(owner, draft.id, {
    changeSummary: "Versiune de probă",
    expectedRevision: saved.revision,
  });
  return { id: draft.id, versionNumber: draft.versionNumber, content };
}
