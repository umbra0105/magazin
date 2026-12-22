import type { AuditService } from "../audit/audit-service";
import type { TwoFactorEvent } from "./two-factor";

/** Actorul evenimentelor pornite de sistem (o blocare după coduri greșite). */
const SYSTEM = { actorId: "system", actorLabel: "system" } as const;

/**
 * Un eveniment 2FA în jurnalul de audit. Rândurile spun cine și ce; nu conțin coduri, secrete sau adrese IP. `emailOf`
 * dă eticheta actorului (contul însuși); un cont dispărut între timp rămâne identificat prin id.
 */
export async function recordTwoFactorEvent(
  audit: AuditService,
  emailOf: (userId: string) => Promise<string | null>,
  event: TwoFactorEvent,
): Promise<void> {
  if (event.type === "ip_locked") {
    await audit.record({
      ...SYSTEM,
      action: "auth.two_factor.ip_locked",
      entity: "auth",
      after: { lockoutMinutes: event.lockoutMinutes },
    });
    return;
  }
  const actor =
    event.type === "locked"
      ? SYSTEM
      : { actorId: event.userId, actorLabel: await emailOf(event.userId) };
  await audit.record({
    ...actor,
    action: `auth.two_factor.${event.type}`,
    entity: "user",
    entityId: event.userId,
    ...(event.type === "locked" && { after: { lockoutMinutes: event.lockoutMinutes } }),
  });
}
