import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { symmetricDecrypt } from "better-auth/crypto";
import { twoFactor } from "better-auth/plugins";
import type { PrismaClient } from "@ecom/db";
import { OWNER_ROLE_KEY } from "../rbac/can";
import { RateLimitedError, type AuthGuard } from "./auth-guard";
import { resolveClientIp } from "./client-ip";
import { matchTotpStep } from "./totp";
import type { ProxyTrust } from "./client-ip";

/**
 * Autentificarea în doi pași pentru conturile de administrare (Faza 20c). Pluginul `twoFactor` din better-auth ține secretul și
 * codurile de rezervă (criptate) și cere codul după parolă; tot ce pluginul NU face stă aici, într-un singur loc:
 * limitarea încercărilor pe cont și pe adresă, refolosirea unui cod, «doar conturi de administrare», cod la dezactivare,
 * dispozitive de încredere anulabile și cu termen fix, sesiune refuzată implicit pe orice altă cale, evenimente pentru jurnal.
 * Inventarul căilor: `docs/SECURITATE-2FA.md`.
 */

export type TwoFactorEvent =
  | {
      type: "enabled" | "disabled" | "backup_codes_regenerated" | "backup_code_used";
      userId: string;
    }
  | { type: "locked"; userId: string; lockoutMinutes: number }
  | { type: "ip_locked"; lockoutMinutes: number };

/** «Ține minte dispozitivul 30 de zile», numărate de la introducerea codului. */
export const TRUST_DEVICE_SECONDS = 30 * 24 * 60 * 60;

/** Rute better-auth pe care aplicația nu le folosește și care ar slăbi 2FA (vezi inventarul). */
export const TWO_FACTOR_CLOSED_PATHS = [
  "/two-factor/get-totp-uri",
  "/two-factor/send-otp",
  "/two-factor/verify-otp",
  "/verify-email",
  "/change-email",
] as const;

/** Rutele 2FA care cheamă argon2. */
export const TWO_FACTOR_HASHING_PATHS = [
  "/two-factor/enable",
  "/two-factor/disable",
  "/two-factor/generate-backup-codes",
] as const;

const VERIFY_TOTP = "/two-factor/verify-totp";
const VERIFY_BACKUP = "/two-factor/verify-backup-code";
const DISABLE = "/two-factor/disable";
const ENABLE = "/two-factor/enable";
const GENERATE_BACKUP = "/two-factor/generate-backup-codes";
const SIGN_IN = "/sign-in/email";
/** Operații după care dispozitivele de încredere nu mai sunt acceptate. */
const TRUST_REVOKING_PATHS = ["/change-password", "/revoke-sessions", "/revoke-other-sessions"];
/**
 * Singurele căi pe care un cont cu 2FA primește o sesiune NOUĂ: conectarea (pluginul o șterge imediat și cere codul),
 * verificarea codului și schimbarea parolei (cere deja o sesiune).
 */
const SESSION_PATHS = new Set([SIGN_IN, VERIFY_TOTP, VERIFY_BACKUP, "/change-password"]);

export interface TwoFactorDeps {
  db: PrismaClient;
  guard: AuthGuard;
  proxy: ProxyTrust;
  /** Numele arătat în aplicația de autentificare (numele magazinului). */
  issuer: () => Promise<string>;
  /** Comutatorul «obligatorie pentru toți administratorii», citit la momentul cererii. */
  isRequired: () => Promise<boolean>;
  onEvent: (event: TwoFactorEvent) => Promise<void> | void;
  sendLockAlert: (data: { email: string; name: string; lockoutMinutes: number }) => Promise<void>;
}

/** Contul are acces în administrare? (aceeași regulă ca `hasAdminAccess`). */
export async function isAdminAccount(
  db: Pick<PrismaClient, "userRole">,
  userId: string,
): Promise<boolean> {
  const role = await db.userRole.findFirst({
    where: {
      userId,
      role: {
        OR: [
          { key: OWNER_ROLE_KEY },
          { permissions: { some: { permission: { key: "admin.access" } } } },
        ],
      },
    },
    select: { userId: true },
  });
  return role !== null;
}

/** Sesiune refuzată implicit: un cont cu 2FA primește una nouă doar pe căile din `SESSION_PATHS`. */
export async function mayCreateSession(
  db: Pick<PrismaClient, "user">,
  userId: string,
  path: string | undefined,
): Promise<boolean> {
  if (path !== undefined && SESSION_PATHS.has(path)) return true;
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { twoFactorEnabled: true },
  });
  return !user?.twoFactorEnabled;
}

/** Dispozitivele de încredere de până acum nu mai sunt acceptate (parolă schimbată, sesiuni închise, resetare). */
export async function revokeTrustedDevices(
  db: Pick<PrismaClient, "twoFactor">,
  userId: string,
  now: Date = new Date(),
): Promise<void> {
  await db.twoFactor.updateMany({ where: { userId }, data: { trustValidFrom: now } });
}

/** Starea unei cereri, trecută de la hook-ul «before» la cel «after» pe contextul cererii. */
interface RequestState {
  userId: string;
  email: string;
  name: string;
  ip: string | null;
  attempt: number;
  /** Verificarea care PORNEȘTE 2FA (configurare), nu una de conectare. */
  enabling: boolean;
  /** Expirarea dispozitivului de încredere folosit la conectare (nu se prelungește). */
  trustExpiresAt: Date | null;
}

// `any`: contextul better-auth al hook-urilor nu are un tip public stabil; folosim doar membrii numiți mai jos.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type HookContext = any;

const stateOf = (ctx: HookContext): RequestState | undefined => ctx.context.ecomTwoFactor;
const keepState = (ctx: HookContext, state: Partial<RequestState>): void => {
  ctx.context.ecomTwoFactor = state;
};

const denied = (status: "UNAUTHORIZED" | "FORBIDDEN", code: string, message: string) =>
  new APIError(status, { code, message });
const invalidCode = () => denied("UNAUTHORIZED", "INVALID_CODE", "Invalid code");

export function twoFactorPlugins(deps: TwoFactorDeps) {
  const ipOf = (ctx: HookContext): string | null =>
    resolveClientIp(ctx.headers ?? ctx.request?.headers, deps.proxy);

  async function signedCookie(ctx: HookContext, name: string): Promise<string | null> {
    const cookie = ctx.context.createAuthCookie(name);
    const value = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
    return typeof value === "string" && value.length > 0 ? value : null;
  }

  /** Contul care trebuie să dea codul: cel al sesiunii (configurare) sau cel al provocării de după parolă. */
  async function challenged(ctx: HookContext) {
    const session = await getSessionFromCtx(ctx);
    if (session) return { user: session.user, hasSession: true };
    const identifier = await signedCookie(ctx, "two_factor");
    if (!identifier) return null;
    const record = await ctx.context.internalAdapter.findVerificationValue(identifier);
    if (!record) return null;
    const user = await ctx.context.internalAdapter.findUserById(record.value);
    return user ? { user, hasSession: false } : null;
  }

  /** Numără încercarea (429 dacă s-a depășit) și pune starea pe cerere. */
  async function beginAttempt(
    ctx: HookContext,
    user: { id: string; email: string; name: string },
    enabling: boolean,
  ): Promise<RequestState> {
    const ip = ipOf(ctx);
    let attempt: number;
    try {
      attempt = await deps.guard.checkSecondFactor(user.email, ip);
    } catch (error) {
      if (!(error instanceof RateLimitedError)) throw error;
      throw new APIError(
        "TOO_MANY_REQUESTS",
        { code: error.code, message: error.message },
        { "Retry-After": String(error.retryAfterSeconds) },
      );
    }
    const state: RequestState = {
      userId: user.id,
      email: user.email,
      name: user.name,
      ip,
      attempt,
      enabling,
      trustExpiresAt: null,
    };
    keepState(ctx, state);
    return state;
  }

  async function failed(state: RequestState): Promise<void> {
    const locks = await deps.guard.recordSecondFactorFailure(state.email, state.ip, state.attempt);
    for (const lock of locks) {
      if (lock.kind === "ip") {
        await deps.onEvent({ type: "ip_locked", lockoutMinutes: lock.lockoutMinutes });
        continue;
      }
      await deps.onEvent({
        type: "locked",
        userId: state.userId,
        lockoutMinutes: lock.lockoutMinutes,
      });
      try {
        await deps.sendLockAlert({
          email: state.email,
          name: state.name,
          lockoutMinutes: lock.lockoutMinutes,
        });
      } catch {
        // un email care nu pleacă nu schimbă blocarea
      }
    }
  }

  /**
   * Secretul sau codurile nu se pot decripta doar dacă s-a schimbat APP_KEY (sau s-a restaurat o copie cu altă cheie): se
   * spune limpede, ca proprietarul să reseteze 2FA.
   */
  async function decrypt(ctx: HookContext, data: string): Promise<string> {
    try {
      return await symmetricDecrypt({ key: ctx.context.secretConfig, data });
    } catch {
      throw denied(
        "UNAUTHORIZED",
        "TWO_FACTOR_UNREADABLE",
        "Two-factor data cannot be read; it has to be reset",
      );
    }
  }

  /** Codul din aplicație: corect ȘI nefolosit (pasul lui se revendică atomic, o singură dată). */
  async function claimTotp(row: { id: string }, secret: string, code: string): Promise<boolean> {
    const step = matchTotpStep(secret, code, Date.now());
    if (step === null) return false;
    const claimed = await deps.db.twoFactor.updateMany({
      where: { id: row.id, OR: [{ lastTotpStep: null }, { lastTotpStep: { lt: BigInt(step) } }] },
      data: { lastTotpStep: BigInt(step) },
    });
    return claimed.count === 1;
  }

  async function isBackupCode(ctx: HookContext, encrypted: string, code: string): Promise<boolean> {
    const codes = JSON.parse(await decrypt(ctx, encrypted)) as unknown;
    return Array.isArray(codes) && codes.includes(code);
  }

  const codeOf = (body: unknown): string => {
    const code = (body as { code?: unknown } | null)?.code;
    return typeof code === "string" ? code.trim() : "";
  };

  const beforeEnable = createAuthMiddleware(async (ctx: HookContext) => {
    const session = await getSessionFromCtx(ctx);
    if (!session) return undefined;
    if (!(await isAdminAccount(deps.db, session.user.id))) {
      throw denied(
        "FORBIDDEN",
        "TWO_FACTOR_ADMIN_ONLY",
        "Two-factor is for administrator accounts",
      );
    }
    return { context: { body: { ...ctx.body, issuer: await deps.issuer(), method: "totp" } } };
  });

  const beforeVerify = createAuthMiddleware(async (ctx: HookContext) => {
    const who = await challenged(ctx);
    if (!who) return undefined;
    const row = await deps.db.twoFactor.findUnique({ where: { userId: who.user.id } });
    if (!row) return undefined;
    // Dacă datele nu se pot citi (cheie schimbată), nu e o încercare de ghicit: se spune înainte de a număra.
    const readable = await decrypt(ctx, ctx.path === VERIFY_BACKUP ? row.backupCodes : row.secret);
    const state = await beginAttempt(ctx, who.user, who.hasSession && !row.verified);
    if (ctx.path === VERIFY_BACKUP) {
      // fără `disableSession`: un cod de rezervă se consumă doar ca să te conectezi
      return { context: { body: { ...ctx.body, disableSession: false } } };
    }
    if (!(await claimTotp(row, readable, codeOf(ctx.body)))) {
      await failed(state);
      throw invalidCode();
    }
    return undefined;
  });

  const beforeDisable = createAuthMiddleware(async (ctx: HookContext) => {
    const session = await getSessionFromCtx(ctx);
    if (!session) return undefined;
    const row = await deps.db.twoFactor.findUnique({ where: { userId: session.user.id } });
    if (!row?.verified) return undefined;
    if ((await deps.isRequired()) && (await isAdminAccount(deps.db, session.user.id))) {
      throw denied(
        "FORBIDDEN",
        "TWO_FACTOR_REQUIRED",
        "Two-factor is mandatory for administrators",
      );
    }
    const state = await beginAttempt(ctx, session.user, false);
    const code = codeOf(ctx.body);
    const ok = /^[0-9]{6}$/.test(code)
      ? await claimTotp(row, await decrypt(ctx, row.secret), code)
      : code !== "" && (await isBackupCode(ctx, row.backupCodes, code));
    if (!ok) {
      await failed(state);
      throw invalidCode();
    }
    await deps.guard.recordSecondFactorSuccess(state.email);
    return undefined;
  });

  /** Cine e conectat înaintea unei operații care închide sesiuni (după ea, sesiunea poate fi alta). */
  const rememberUser = createAuthMiddleware(async (ctx: HookContext) => {
    const session = await getSessionFromCtx(ctx);
    if (session) keepState(ctx, { userId: session.user.id });
    return undefined;
  });

  /**
   * La conectare: un dispozitiv de încredere creat înaintea ultimei anulări se șterge (pluginul va cere codul), iar pentru
   * unul valid se reține expirarea, ca reînnoirea făcută de plugin să nu o prelungească.
   */
  const beforeSignIn = createAuthMiddleware(async (ctx: HookContext) => {
    const value = await signedCookie(ctx, "trust_device");
    const identifier = value?.split("!")[1];
    if (!identifier) return undefined;
    const record = await ctx.context.internalAdapter.findVerificationValue(identifier);
    if (!record) return undefined;
    const row = await deps.db.twoFactor.findUnique({
      where: { userId: record.value },
      select: { trustValidFrom: true },
    });
    if (!row) return undefined;
    if (new Date(record.createdAt).getTime() < row.trustValidFrom.getTime()) {
      await ctx.context.internalAdapter.deleteVerificationByIdentifier(identifier);
      return undefined;
    }
    keepState(ctx, { trustExpiresAt: new Date(record.expiresAt) });
    return undefined;
  });

  const afterSignIn = createAuthMiddleware(async (ctx: HookContext) => {
    const expiresAt = stateOf(ctx)?.trustExpiresAt;
    if (!expiresAt) return;
    const { name } = ctx.context.createAuthCookie("trust_device");
    const cookies: string[] = ctx.context.responseHeaders?.getSetCookie() ?? [];
    for (const line of cookies) {
      if (!line.startsWith(`${name}=`)) continue;
      const value = decodeURIComponent(line.slice(name.length + 1).split(";")[0]!);
      const identifier = /!(trust-device-[^.]+)/.exec(value)?.[1];
      if (identifier) {
        await ctx.context.internalAdapter.updateVerificationByIdentifier(identifier, { expiresAt });
      }
    }
  });

  const afterVerify = createAuthMiddleware(async (ctx: HookContext) => {
    const state = stateOf(ctx);
    if (!state) return;
    const returned = ctx.context.returned;
    if (isAPIError(returned)) {
      const code = (returned.body as { code?: string } | undefined)?.code;
      if (code === "INVALID_BACKUP_CODE") await failed(state);
      return;
    }
    await deps.guard.recordSecondFactorSuccess(state.email);
    if (ctx.path === VERIFY_BACKUP) {
      await deps.onEvent({ type: "backup_code_used", userId: state.userId });
    }
    if (!state.enabling) return;
    // La activare se închid celelalte sesiuni ale contului; rămâne doar cea nouă.
    const current = ctx.context.newSession?.session.token;
    const others = await deps.db.session.findMany({
      where: { userId: state.userId, ...(current && { token: { not: current } }) },
      select: { token: true },
    });
    for (const { token } of others) await ctx.context.internalAdapter.deleteSession(token);
    await deps.onEvent({ type: "enabled", userId: state.userId });
  });

  const afterAccountChange = createAuthMiddleware(async (ctx: HookContext) => {
    const userId = stateOf(ctx)?.userId;
    if (!userId || isAPIError(ctx.context.returned)) return;
    if (ctx.path === DISABLE) await deps.onEvent({ type: "disabled", userId });
    else if (ctx.path === GENERATE_BACKUP) {
      await deps.onEvent({ type: "backup_codes_regenerated", userId });
    } else await revokeTrustedDevices(deps.db, userId);
  });

  const at =
    (...paths: readonly string[]) =>
    (context: { path?: string }) =>
      context.path !== undefined && paths.includes(context.path);

  /** După pluginul `twoFactor` în listă: hook-urile «after» de aici rulează după ale lui. */
  const guardPlugin = {
    id: "ecom-two-factor",
    hooks: {
      before: [
        { matcher: at(ENABLE), handler: beforeEnable },
        { matcher: at(VERIFY_TOTP, VERIFY_BACKUP), handler: beforeVerify },
        { matcher: at(DISABLE), handler: beforeDisable },
        { matcher: at(GENERATE_BACKUP, ...TRUST_REVOKING_PATHS), handler: rememberUser },
        { matcher: at(SIGN_IN), handler: beforeSignIn },
      ],
      after: [
        { matcher: at(SIGN_IN), handler: afterSignIn },
        { matcher: at(VERIFY_TOTP, VERIFY_BACKUP), handler: afterVerify },
        {
          matcher: at(DISABLE, GENERATE_BACKUP, ...TRUST_REVOKING_PATHS),
          handler: afterAccountChange,
        },
      ],
    },
  } satisfies BetterAuthPlugin;

  return [twoFactor({ trustDeviceMaxAge: TRUST_DEVICE_SECONDS }), guardPlugin];
}
