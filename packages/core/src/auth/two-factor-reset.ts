import { z } from "zod";
import type { PrismaClient } from "@ecom/db";
import { DomainError, ValidationError } from "@ecom/shared";
import { AuditService } from "../audit/audit-service";
import { createPrismaAuditStore } from "../audit/prisma-store";

export const RESET_TWO_FACTOR_CLI_REASON = "comandă de pe server";

/**
 * Scoate 2FA de pe un cont: secretul, codurile de rezervă și, odată cu rândul, dispozitivele de încredere (la o nouă
 * activare `trustValidFrom` e nou, deci cele vechi rămân nevalabile). `false` dacă nu era nimic de scos.
 */
export async function removeTwoFactor(
  db: Pick<PrismaClient, "user" | "twoFactor">,
  userId: string,
): Promise<boolean> {
  const rows = await db.twoFactor.deleteMany({ where: { userId } });
  const flagged = await db.user.updateMany({
    where: { id: userId, twoFactorEnabled: true },
    data: { twoFactorEnabled: false },
  });
  return rows.count > 0 || flagged.count > 0;
}

export interface CliTwoFactorReset {
  userId: string;
  email: string;
  hadTwoFactor: boolean;
  /** Sesiunile închise în bază; de șters din cache DUPĂ commit (`revokeCachedSessions`). */
  sessionTokens: string[];
}

/**
 * Recuperarea din linia de comandă (`admin:reset-2fa`), pentru ultimul proprietar care și-a pierdut telefonul și codurile de
 * rezervă, sau după schimbarea APP_KEY. Scoate 2FA, închide toate sesiunile și scrie în jurnal. Nu atinge parola. Se apelează
 * într-o tranzacție. Nu depinde de APP_KEY: nu decriptează nimic.
 */
export async function resetTwoFactorFromCli(
  db: Pick<PrismaClient, "user" | "twoFactor" | "session" | "auditLog">,
  emailInput: string,
): Promise<CliTwoFactorReset> {
  const parsed = z.string().trim().pipe(z.email()).safeParse(emailInput);
  if (!parsed.success) throw new ValidationError("Email invalid");
  const email = parsed.data.toLowerCase();
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) {
    throw new DomainError("ADMIN_USER_NOT_FOUND", "Nu există niciun utilizator cu acest email.");
  }
  if (!(await removeTwoFactor(db, user.id))) {
    return { userId: user.id, email, hadTwoFactor: false, sessionTokens: [] };
  }
  const sessions = await db.session.findMany({
    where: { userId: user.id },
    select: { token: true },
  });
  await db.session.deleteMany({ where: { userId: user.id } });
  await new AuditService(createPrismaAuditStore(db)).record({
    actorId: "cli",
    actorLabel: "cli:admin:reset-2fa",
    action: "auth.two_factor.reset",
    entity: "user",
    entityId: user.id,
    after: { reason: RESET_TWO_FACTOR_CLI_REASON, sessions: sessions.length },
  });
  return {
    userId: user.id,
    email,
    hadTwoFactor: true,
    sessionTokens: sessions.map((session) => session.token),
  };
}
