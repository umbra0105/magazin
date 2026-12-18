/**
 * «Verifică acum» din ecranul «Actualizări»: rulează verificarea de integritate, memorează rezultatul (`system.integrity`) și
 * lasă un rând de audit cu NUMERELE (nu lista fișierelor). Doar cine are `settings.security.write`. Nu aruncă pe un rezultat
 * prost: integritatea e doar avertisment.
 */
import { assertCan, type PermissionSubject } from "../rbac/can";
import { verifyIntegrity, type IntegrityResult } from "./integrity";
import { lockSystem, recordSystemAudit, writeSystemValue, type SystemDb } from "./state";

export async function runIntegrityCheck(
  db: SystemDb,
  subject: PermissionSubject,
  input: { root: string; manifestPath: string; now?: () => Date },
): Promise<IntegrityResult> {
  assertCan(subject, "settings.security.write");
  // verificarea citește discul, nu baza: o facem înainte de blocarea de tranzacție
  const result = await verifyIntegrity(input);
  await lockSystem(db);
  await writeSystemValue(db, "integrity", result);
  await recordSystemAudit(db, {
    subject,
    action: "system.integrity_checked",
    entityId: "system.integrity",
    after: {
      status: result.status,
      total: result.total,
      modified: result.modified.length,
      missing: result.missing.length,
      added: result.added.length,
    },
  });
  return result;
}
