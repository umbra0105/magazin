import type { PrismaClient } from "@ecom/db";

/**
 * Retenția înregistrărilor de autentificare (Blocul C, C-02). Fără ea, înregistrările în masă cu emailuri inventate lasă
 * în baza de date conturi neverificate și rânduri `verification` expirate, fără sfârșit.
 *
 *  - Conturile cu puncte de loialitate (Faza 15b) nu se șterg: registrul de puncte le păstrează (și cheia externă ar opri
 *    tot lotul).
 *  - Conturi: se șterg DOAR cele neverificate, fără niciun rol, mai vechi decât termenul, și DOAR dacă verificarea emailului
 *    e cerută (`auth.requireEmailVerification`): altfel un cont neverificat este un cont obișnuit și nu se atinge. Termenul
 *    efectiv nu e niciodată mai scurt decât valabilitatea linkului de verificare plus 24 de ore.
 *  - `verification`: rândurile expirate de mai mult de o zi.
 *  - Invitațiile de administrare: cele expirate de peste `auth.adminInviteRetentionDays` zile (conturile nu se ating).
 * Se șterge în loturi, ca o curățare mare să nu țină tranzacții lungi.
 */

export interface AuthRetentionOptions {
  now?: Date;
  requireEmailVerification: boolean;
  /** Vechimea (zile) după care un cont neverificat se șterge. */
  unverifiedAccountDays: number;
  /** Valabilitatea linkului de verificare (ore): termenul efectiv e cel puțin aceasta plus 24 h. */
  emailVerificationHours: number;
  /** Zile de la expirare după care o invitație de administrare se șterge; lipsă = nu se șterg. */
  adminInviteRetentionDays?: number;
}

export interface AuthRetentionResult {
  users: number;
  verifications: number;
  invitations: number;
}

const HOUR = 3600 * 1000;
const BATCH = 500;
/** Un rând `verification` expirat de mai puțin de atât se păstrează (diagnostic). */
const VERIFICATION_GRACE_MS = 24 * HOUR;

export async function purgeStaleAuthRecords(
  db: PrismaClient,
  options: AuthRetentionOptions,
): Promise<AuthRetentionResult> {
  const now = options.now ?? new Date();
  let users = 0;

  if (options.requireEmailVerification) {
    const minHours = options.emailVerificationHours + 24;
    const hours = Math.max(options.unverifiedAccountDays * 24, minHours);
    const cutoff = new Date(now.getTime() - hours * HOUR);
    for (;;) {
      const stale = await db.user.findMany({
        where: {
          emailVerified: false,
          createdAt: { lt: cutoff },
          roles: { none: {} },
          loyaltyAccount: { is: null },
        },
        select: { id: true },
        take: BATCH,
      });
      if (stale.length === 0) break;
      const { count } = await db.user.deleteMany({
        where: {
          id: { in: stale.map((u) => u.id) },
          emailVerified: false,
          roles: { none: {} },
          loyaltyAccount: { is: null },
        },
      });
      users += count;
      if (stale.length < BATCH) break;
    }
  }

  const expired = await db.verification.deleteMany({
    where: { expiresAt: { lt: new Date(now.getTime() - VERIFICATION_GRACE_MS) } },
  });

  let invitations = 0;
  if (options.adminInviteRetentionDays !== undefined) {
    const cutoff = new Date(now.getTime() - options.adminInviteRetentionDays * 24 * HOUR);
    invitations = (await db.adminInvitation.deleteMany({ where: { expiresAt: { lt: cutoff } } }))
      .count;
  }

  return { users, verifications: expired.count, invitations };
}
