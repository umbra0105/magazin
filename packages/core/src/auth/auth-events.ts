import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import type { PrismaClient } from "@ecom/db";
import type { AuditService } from "../audit/audit-service";
import { isAdminAccount } from "./two-factor";

/** Ce s-a întâmplat cu un cont, pentru jurnal. Nu conține parole, coduri, tokenuri sau adrese IP. */
export type AuthEvent =
  | { type: "signed_in"; userId: string; method: "password" | "totp" | "backup_code" | "sign_up" }
  | { type: "password_changed"; userId: string }
  | { type: "password_reset"; userId: string }
  | { type: "session_password_locked"; userId: string; lockoutMinutes: number };

const METHODS = {
  "/sign-in/email": "password",
  "/sign-up/email": "sign_up",
  "/two-factor/verify-totp": "totp",
  "/two-factor/verify-backup-code": "backup_code",
} as const;
const CHANGE_PASSWORD = "/change-password";
/** Căile care, cu o sesiune deja deschisă, confirmă o activare 2FA, nu o conectare. */
const VERIFY_PATHS = new Set(["/two-factor/verify-totp", "/two-factor/verify-backup-code"]);

// `any`: contextul better-auth al hook-urilor nu are un tip public stabil; folosim doar membrii numiți mai jos.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type HookContext = any;

/**
 * Se pune DUPĂ pluginul 2FA: la parola unui cont cu 2FA, acela șterge sesiunea abia creată, iar aici nu mai rămâne nimic
 * de notat (parola singură nu e o conectare). `emit` nu are voie să arunce.
 */
export function authEventsPlugin(emit: (event: AuthEvent) => Promise<void>): BetterAuthPlugin {
  return {
    id: "ecom-auth-events",
    hooks: {
      before: [
        {
          matcher: (ctx) => VERIFY_PATHS.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx: HookContext) => {
            if (await getSessionFromCtx(ctx)) ctx.context.ecomAlreadySignedIn = true;
          }),
        },
      ],
      after: [
        {
          matcher: (ctx) => ctx.path === CHANGE_PASSWORD || Object.hasOwn(METHODS, ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx: HookContext) => {
            if (isAPIError(ctx.context.returned)) return;
            if (ctx.path === CHANGE_PASSWORD) {
              const userId: string | undefined =
                ctx.context.session?.user.id ?? ctx.context.newSession?.user.id;
              if (userId) await emit({ type: "password_changed", userId });
              return;
            }
            const userId: string | undefined = ctx.context.newSession?.user.id;
            if (!userId || ctx.context.ecomAlreadySignedIn) return;
            const method = METHODS[ctx.path as keyof typeof METHODS];
            await emit({ type: "signed_in", userId, method });
          }),
        },
      ],
    },
  };
}

const ACTIONS = {
  signed_in: "auth.signed_in",
  password_changed: "auth.password.changed",
  password_reset: "auth.password.reset",
  session_password_locked: "auth.session_password_locked",
} as const;

/**
 * Rândul din jurnalul de audit. Jurnalul nu se poate șterge, deci emailul se scrie doar pentru conturile de administrare;
 * un client e identificat prin id.
 */
export async function recordAuthEvent(
  audit: Pick<AuditService, "record">,
  db: Pick<PrismaClient, "user" | "userRole">,
  event: AuthEvent,
): Promise<void> {
  const entry = { action: ACTIONS[event.type], entity: "user", entityId: event.userId };
  if (event.type === "session_password_locked") {
    await audit.record({
      actorId: "system",
      actorLabel: "system",
      ...entry,
      after: { lockoutMinutes: event.lockoutMinutes },
    });
    return;
  }
  const user = (await isAdminAccount(db, event.userId))
    ? await db.user.findUnique({ where: { id: event.userId }, select: { email: true } })
    : null;
  await audit.record({
    actorId: event.userId,
    actorLabel: user?.email ?? null,
    ...entry,
    ...(event.type === "signed_in" && { after: { method: event.method } }),
  });
}
