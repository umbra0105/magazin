import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import type { PrismaClient } from "@ecom/db";
import { createLogger } from "@ecom/shared";
import { readCheckoutConsent, type CheckoutConsent } from "../orders/consent";
import type { SettingGroupValue } from "../settings";
import { RateLimitedError, type AuthGuard } from "./auth-guard";
import { authEventsPlugin, type AuthEvent } from "./auth-events";
import { resolveClientIp } from "./client-ip";
import { hashPassword, isPasswordWorkSaturated, verifyPassword } from "./password";
import type { AuthSecondaryStorage } from "./redis-storage";
import { createResetLinks } from "./reset-links";
import { SESSION_PASSWORD_CLOSED_PATHS, sessionPasswordPlugin } from "./session-password";
import {
  TWO_FACTOR_CLOSED_PATHS,
  TWO_FACTOR_HASHING_PATHS,
  mayCreateSession,
  revokeTrustedDevices,
  twoFactorPlugins,
  type TwoFactorEvent,
} from "./two-factor";

export type AuthSettings = SettingGroupValue<"auth">;

/**
 * Trimiterea emailurilor tranzacționale. Implementarea (coada) stă în aplicație. Un email care nu
 * pleacă NU trebuie să strice înregistrarea sau cererea de resetare, nici să dea un răspuns diferit
 * pentru un cont existent față de unul inexistent: erorile se înghit aici (și se loghează fără
 * conținut de către implementare).
 */
export interface AuthEmailSender {
  /** Emite tokenul de verificare (24h, unică folosință) și pune emailul în coadă. */
  sendVerification(data: { userId: string; email: string; name: string }): Promise<void>;
  /** `token` e tokenul de resetare al Better Auth (1h, unică folosință). */
  sendPasswordReset(data: { email: string; name: string; token: string }): Promise<void>;
  /** Contul s-a blocat după prea multe coduri greșite la al doilea factor. */
  sendTwoFactorLockAlert?(data: {
    email: string;
    name: string;
    lockoutMinutes: number;
  }): Promise<void>;
}

export interface CreateAuthDeps {
  db: PrismaClient;
  secondaryStorage: AuthSecondaryStorage;
  /** `APP_URL` și secretul derivat din `APP_KEY`; nu vin din setări. */
  appUrl: string;
  secret: string;
  isProduction: boolean;
  settings: AuthSettings;
  guard: AuthGuard;
  /**
   * Apelat când o conectare produce o blocare temporară (`pair`: email + adresă; `ip`: adresa) sau o alertă
   * (`email_alert`: același email greșit de la multe adrese; NU blochează). Pentru audit; nu primește parole sau adrese IP.
   */
  onLoginLock?: (data: {
    kind: "pair" | "ip" | "email_alert";
    email: string;
    lockoutMinutes: number;
  }) => Promise<void> | void;
  /** Contul s-a blocat după prea multe parole greșite date dintr-o sesiune deschisă. Pentru audit. */
  onSessionPasswordLock?: (data: {
    userId: string;
    lockoutMinutes: number;
  }) => Promise<void> | void;
  /** Conectări, schimbări și resetări de parolă, pentru jurnal. O eroare aici nu strică acțiunea utilizatorului. */
  onAuthEvent?: (event: AuthEvent) => Promise<void> | void;
  /** Trimiterea emailurilor (coadă) se leagă în punctul de emailuri; până atunci lipsește. */
  email?: AuthEmailSender;
  /** Numele magazinului, arătat în aplicația de autentificare. Lipsă = adresa magazinului. */
  totpIssuer?: () => Promise<string>;
  /** `auth.requireAdminTwoFactor`, citit la momentul cererii. Lipsă = oprit. */
  isTwoFactorRequired?: () => Promise<boolean>;
  /** Evenimentele 2FA, pentru jurnal; nu primesc coduri, secrete sau adrese IP. */
  onTwoFactorEvent?: (event: TwoFactorEvent) => Promise<void> | void;
  /** Acordul valabil la crearea contului; implicit cel al finalizării comenzii, citit din bază. */
  readSignUpConsent?: () => Promise<CheckoutConsent>;
}

const DAY_SECONDS = 24 * 60 * 60;

const tooManyRequests = (error: RateLimitedError) =>
  new APIError(
    "TOO_MANY_REQUESTS",
    { code: error.code, message: error.message },
    { "Retry-After": String(error.retryAfterSeconds) },
  );

const emailOf = (body: unknown): string | null => {
  const email = (body as { email?: unknown } | null)?.email;
  return typeof email === "string" && email.length > 0 ? email : null;
};

/** Rutele care cheamă argon2: la coadă plină se refuză imediat (429). */
const HASHING_PATHS = new Set<string>([
  ...TWO_FACTOR_HASHING_PATHS,
  "/sign-in/email",
  "/sign-up/email",
  "/reset-password",
  "/change-password",
]);

/** Lungimea maximă a unei adrese de email (RFC 5321). Hook-ul rulează pe corpul BRUT, înainte de validarea Zod. */
const MAX_EMAIL_LENGTH = 254;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+$/;

/** Same răspuns ca la un email greșit al Better Auth: nu depinde de existența contului. */
const invalidEmail = () =>
  new APIError("BAD_REQUEST", { code: "INVALID_EMAIL", message: "Invalid email" });

const refusedTerms = (code: "TERMS_NOT_ACCEPTED" | "TERMS_CHANGED") =>
  new APIError("BAD_REQUEST", { code, message: "Terms not accepted" });

/**
 * Crearea contului cere bifa pentru Termeni și Confidențialitate și versiunea acordului pe care a văzut-o clientul. Textul
 * și versiunea care se salvează sunt ale serverului, ca la comandă.
 */
async function acceptedSignUpConsent(
  body: unknown,
  read: () => Promise<CheckoutConsent>,
): Promise<CheckoutConsent> {
  const sent = body as { acceptTerms?: unknown; termsVersion?: unknown } | null | undefined;
  if (sent?.acceptTerms !== true) throw refusedTerms("TERMS_NOT_ACCEPTED");
  const current = await read();
  if (sent.termsVersion !== current.version) throw refusedTerms("TERMS_CHANGED");
  return current;
}

/**
 * Instanța Better Auth. Politica de securitate stă aici, într-un singur loc:
 * parole argon2id, minim 12 caractere, sesiuni în DB cu cache Redis, cookie httpOnly/lax,
 * toate sesiunile revocate la schimbarea sau resetarea parolei.
 * Rate limiting-ul propriu al Better Auth e oprit: îl înlocuiește limitatorul din `rate-limit`.
 */
export function createAuth(deps: CreateAuthDeps) {
  const { settings, email } = deps;
  const logger = createLogger();
  const readSignUpConsent = deps.readSignUpConsent ?? (() => readCheckoutConsent(deps.db));
  const resetLinks = createResetLinks(deps.secondaryStorage, settings.passwordResetMinutes * 60);
  const emit = async (event: AuthEvent): Promise<void> => {
    try {
      await deps.onAuthEvent?.(event);
    } catch (error) {
      logger.error({ type: event.type, err: error }, "auth: evenimentul nu a ajuns în jurnal");
    }
  };

  return betterAuth({
    appName: "ecom",
    baseURL: deps.appUrl,
    secret: deps.secret,
    database: prismaAdapter(deps.db, { provider: "postgresql" }),
    secondaryStorage: deps.secondaryStorage,
    // Tokenurile (resetarea parolei) se păstrează hash-uite: cine citește Redis sau fișierul AOF nu poate folosi un token
    // în viață (C-11). Fără asta cheia era `verification:reset-password:<token>`, adică tokenul în clar.
    verification: { storeIdentifier: "hashed" },
    // Pagina de eroare a Better Auth afișează (în dezvoltare) sau pune în adresă (în producție) text din cerere, pe
    // originea magazinului (C-20). Nu o folosim: erorile se afișează în formularele proprii.
    disabledPaths: ["/error", ...TWO_FACTOR_CLOSED_PATHS, ...SESSION_PASSWORD_CLOSED_PATHS],
    plugins: [
      // primul: un cont blocat nu mai ajunge nici la verificarea codului de la dezactivare
      sessionPasswordPlugin({
        guard: deps.guard,
        onLock: deps.onSessionPasswordLock ?? (() => undefined),
      }),
      ...twoFactorPlugins({
        db: deps.db,
        guard: deps.guard,
        proxy: settings,
        issuer: deps.totpIssuer ?? (async () => new URL(deps.appUrl).host),
        isRequired: deps.isTwoFactorRequired ?? (async () => false),
        onEvent: deps.onTwoFactorEvent ?? (() => undefined),
        sendLockAlert: async (data) => {
          await email?.sendTwoFactorLockAlert?.(data);
        },
      }),
      // după 2FA: parola unui cont cu 2FA nu e încă o conectare
      authEventsPlugin(emit),
    ],
    // Sesiune refuzată implicit pentru un cont cu 2FA, pe orice cale care nu e în lista din `two-factor.ts`.
    user: {
      // Scrise doar de server (`input: false`) și neîntoarse în răspunsuri (`returned: false`).
      additionalFields: {
        termsAcceptedAt: { type: "date", required: false, input: false, returned: false },
        termsConsentText: { type: "string", required: false, input: false, returned: false },
        termsConsentVersion: { type: "string", required: false, input: false, returned: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          // În același INSERT cu contul: un cont creat din formular nu rămâne niciodată fără acordul salvat.
          before: async (user, context) => {
            if (context?.path !== "/sign-up/email") return undefined;
            const consent = await acceptedSignUpConsent(context.body, readSignUpConsent);
            return {
              data: {
                ...user,
                termsAcceptedAt: new Date(),
                termsConsentText: consent.text,
                termsConsentVersion: consent.version,
              },
            };
          },
        },
      },
      session: {
        create: {
          before: async (session, context) => {
            if (!(await mayCreateSession(deps.db, session.userId, context?.path))) return false;
            return undefined;
          },
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: settings.minPasswordLength,
      requireEmailVerification: settings.requireEmailVerification,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }) => {
        await resetLinks.used(user.id);
        await revokeTrustedDevices(deps.db, user.id);
        await emit({ type: "password_reset", userId: user.id });
      },
      password: { hash: hashPassword, verify: verifyPassword },
      // Resetarea: tokenul Better Auth (stocat în `verification`, se șterge la folosire = unică folosință). Doar ultimul
      // link cerut e bun (`reset-links.ts`).
      resetPasswordTokenExpiresIn: settings.passwordResetMinutes * 60,
      ...(email && {
        sendResetPassword: async ({ user, token }) => {
          try {
            // întâi se ține minte linkul nou: dacă nu reușește, nu pleacă niciun email
            await resetLinks.issued(user.id, token);
            await email.sendPasswordReset({ email: user.email, name: user.name, token });
          } catch {
            // Nu dăm erori diferite pentru cont existent/inexistent și nu blocăm cererea.
          }
        },
      }),
    },
    emailVerification: {
      sendOnSignUp: settings.requireEmailVerification,
      // Linkul Better Auth (JWT, reutilizabil) NU se folosește: `EmailVerificationService` emite un
      // token de unică folosință, iar `sendVerification` îl pune în coadă.
      ...(email && {
        sendVerificationEmail: async ({ user }) => {
          try {
            await email.sendVerification({ userId: user.id, email: user.email, name: user.name });
          } catch {
            // un email care nu pleacă nu blochează înregistrarea
          }
        },
      }),
    },
    session: {
      expiresIn: settings.customerSessionDays * DAY_SECONDS,
      updateAge: DAY_SECONDS,
      // Sursa rămâne DB (listare/revocare); Redis e doar cache.
      storeSessionInDatabase: true,
    },
    advanced: {
      useSecureCookies: deps.isProduction,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure: deps.isProduction },
    },
    rateLimit: { enabled: false },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Coada de argon2 e plină (C-06): respingere imediată (429), înainte de orice contor sau muncă costisitoare.
        if (HASHING_PATHS.has(ctx.path) && isPasswordWorkSaturated()) {
          throw tooManyRequests(new RateLimitedError(1));
        }
        // Un link de resetare înlocuit de unul mai nou e refuzat înainte să fie consumat.
        if (ctx.path === "/reset-password") {
          const token: unknown = ctx.body?.token ?? ctx.query?.token;
          if (typeof token === "string" && token) {
            const verification = await ctx.context.internalAdapter.findVerificationValue(
              `reset-password:${token}`,
            );
            if (verification && (await resetLinks.isReplaced(verification.value, token))) {
              throw new APIError("BAD_REQUEST", {
                code: "INVALID_TOKEN",
                message: "Invalid token",
              });
            }
          }
          return undefined;
        }
        // La schimbarea parolei se închid mereu celelalte sesiuni, indiferent ce trimite clientul.
        if (ctx.path === "/change-password") {
          return { context: { ...ctx, body: { ...ctx.body, revokeOtherSessions: true } } };
        }
        const email = emailOf(ctx.body);
        if (!email) return undefined;
        // Emailul din corpul brut intră în chei de contor: se validează ÎNAINTE (lungime, formă), ca o intrare de
        // megabytes să nu devină chei Redis de megabytes și să nu ajungă în nicio muncă costisitoare (C-07).
        if (email.length > MAX_EMAIL_LENGTH || !EMAIL_SHAPE.test(email)) throw invalidEmail();
        const ip = resolveClientIp(ctx.headers ?? ctx.request?.headers, settings);
        try {
          if (ctx.path === "/sign-in/email") {
            await deps.guard.checkLogin(email, ip);
          } else if (ctx.path === "/sign-up/email") {
            await deps.guard.checkRegister(email, ip);
          } else if (ctx.path === "/request-password-reset") {
            await deps.guard.checkPasswordReset(email, ip);
          } else if (ctx.path === "/send-verification-email") {
            await deps.guard.checkVerificationResend(email, ip);
          }
        } catch (error) {
          if (error instanceof RateLimitedError) throw tooManyRequests(error);
          throw error;
        }
        // Aici, înaintea Better Auth: la un email deja folosit el răspunde ca la un cont nou (fără enumerare), deci refuzul
        // pentru acordul lipsă trebuie să nu depindă de existența contului.
        if (ctx.path === "/sign-up/email") {
          await acceptedSignUpConsent(ctx.body, readSignUpConsent);
        }
        return undefined;
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email") return;
        const email = emailOf(ctx.body);
        if (!email) return;
        const returned = ctx.context.returned;
        if (isAPIError(returned)) {
          // Contează doar credențialele greșite; limitările (429) și "email neverificat" (parola era
          // corectă) nu sunt eșecuri de parolă.
          if (
            (returned.body as { code?: string } | undefined)?.code !== "INVALID_EMAIL_OR_PASSWORD"
          )
            return;
          const ip = resolveClientIp(ctx.headers ?? ctx.request?.headers, settings);
          for (const lock of await deps.guard.recordLoginFailure(email, ip)) {
            await deps.onLoginLock?.({
              kind: lock.kind,
              email,
              lockoutMinutes: lock.lockoutMinutes,
            });
          }
        } else if (ctx.context.newSession) {
          const ip = resolveClientIp(ctx.headers ?? ctx.request?.headers, settings);
          await deps.guard.recordLoginSuccess(email, ip);
        }
      }),
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
