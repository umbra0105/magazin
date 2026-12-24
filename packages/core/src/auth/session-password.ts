import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { RateLimitedError, type AuthGuard } from "./auth-guard";

/**
 * Parola cerută unui cont DEJA conectat (schimbarea parolei, pornirea sau oprirea 2FA, coduri de rezervă noi) are o limită
 * de încercări pe cont (C-42): cine pune mâna doar pe sesiune nu poate ghici parola. Încercarea se numără ÎNAINTE de
 * verificare (o rafală de cereri nu trece de limită), o parolă corectă golește contorul, iar conectarea are alte contoare,
 * deci blocarea de aici nu ține pe nimeni în afara contului.
 */
export const SESSION_PASSWORD_PATHS: readonly string[] = [
  "/change-password",
  "/two-factor/enable",
  "/two-factor/disable",
  "/two-factor/generate-backup-codes",
];

/** Rute better-auth nefolosite de aplicație care ar verifica parola fără nimic din cele de mai sus. */
export const SESSION_PASSWORD_CLOSED_PATHS = ["/verify-password"] as const;

export interface SessionPasswordDeps {
  guard: AuthGuard;
  /** Contul a fost blocat pentru o vreme (pentru jurnal); nu primește parole. */
  onLock: (data: { userId: string; lockoutMinutes: number }) => Promise<void> | void;
}

interface RequestState {
  userId: string;
  email: string;
  attempt: number;
}

// `any`: contextul better-auth al hook-urilor nu are un tip public stabil; folosim doar membrii numiți mai jos.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type HookContext = any;

export function sessionPasswordPlugin(deps: SessionPasswordDeps) {
  const matcher = (context: { path?: string }) =>
    context.path !== undefined && SESSION_PASSWORD_PATHS.includes(context.path);

  const before = createAuthMiddleware(async (ctx: HookContext) => {
    const session = await getSessionFromCtx(ctx);
    // fără sesiune, ruta refuză singură, înainte de orice parolă
    if (!session) return undefined;
    let attempt: number;
    try {
      attempt = await deps.guard.checkSessionPassword(session.user.email);
    } catch (error) {
      if (!(error instanceof RateLimitedError)) throw error;
      throw new APIError(
        "TOO_MANY_REQUESTS",
        { code: error.code, message: error.message },
        { "Retry-After": String(error.retryAfterSeconds) },
      );
    }
    const state: RequestState = { userId: session.user.id, email: session.user.email, attempt };
    ctx.context.ecomSessionPassword = state;
    return undefined;
  });

  const after = createAuthMiddleware(async (ctx: HookContext) => {
    const state = ctx.context.ecomSessionPassword as RequestState | undefined;
    if (!state) return;
    const returned = ctx.context.returned;
    if (isAPIError(returned)) {
      // alt refuz (de exemplu parola nouă prea scurtă) nu spune nimic despre parola curentă
      if ((returned.body as { code?: string } | undefined)?.code !== "INVALID_PASSWORD") return;
      const lockoutMinutes = await deps.guard.recordSessionPasswordFailure(
        state.email,
        state.attempt,
      );
      if (lockoutMinutes > 0) await deps.onLock({ userId: state.userId, lockoutMinutes });
      return;
    }
    await deps.guard.recordSessionPasswordSuccess(state.email);
  });

  return {
    id: "ecom-session-password",
    hooks: { before: [{ matcher, handler: before }], after: [{ matcher, handler: after }] },
  } satisfies BetterAuthPlugin;
}
