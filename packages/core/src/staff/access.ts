import type { Prisma, PrismaClient } from "@ecom/db";
import { AuditService } from "../audit/audit-service";
import { createPrismaAuditStore } from "../audit/prisma-store";
import { inTx } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { PermissionService } from "../rbac/permission-service";

export type StaffDb = PrismaClient | Prisma.TransactionClient;

export interface StaffAccessDeps {
  db: StaffDb;
  /** Ceasul (se injectează doar în teste). */
  now?: () => Date;
  /** Jurnalul scris în ACEEAȘI tranzacție cu schimbarea: fără rând de audit, schimbarea nu rămâne. */
  audit?: (tx: Prisma.TransactionClient) => AuditService;
  /** Cum se recitesc drepturile actorului, sub blocare. Se schimbă doar în teste. */
  loadActor?: (tx: Prisma.TransactionClient, userId: string) => Promise<PermissionSubject | null>;
}

export const auditOf = (deps: StaffAccessDeps, tx: Prisma.TransactionClient): AuditService =>
  deps.audit?.(tx) ?? new AuditService(createPrismaAuditStore(tx));

/**
 * Orice scriere pe conturi și roluri: permisiunea `users.manage`, apoi o singură scriere odată (blocare în tranzacție) și
 * drepturile actorului RECITITE din bază. Astfel o cerere pornită înaintea unei retrageri nu mai trece, iar două cereri
 * simultane nu pot lăsa magazinul fără Owner.
 */
export async function asUserManager<T>(
  deps: StaffAccessDeps,
  subject: PermissionSubject | null,
  fn: (tx: Prisma.TransactionClient, actor: PermissionSubject) => Promise<T>,
): Promise<T> {
  assertCan(subject, "users.manage");
  return inTx(deps.db, async (tx) => {
    await lockStaffAccess(tx);
    const load = deps.loadActor ?? ((db, userId) => new PermissionService(db).loadSubject(userId));
    const actor = await load(tx, subject.userId);
    assertCan(actor, "users.manage");
    return fn(tx, actor);
  });
}

/** Se eliberează singură la sfârșitul tranzacției. */
export async function lockStaffAccess(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ecom:staff-access'))`;
}
