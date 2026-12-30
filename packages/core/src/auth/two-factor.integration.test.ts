import { randomBytes } from "node:crypto";
import { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import type { AuditInput } from "../audit/audit-service";
import { authSettings } from "../test-utils/auth-settings";
import { totpCodeNow, totpSecretFromUri } from "../test-utils/totp";
import { createAuth, type AuthSettings } from "./auth";
import { recordAuthEvent, type AuthEvent } from "./auth-events";
import { AuthGuard } from "./auth-guard";
import { MemoryCounterStore } from "./counter-store";
import { createRedisSecondaryStorage } from "./redis-storage";
import type { TwoFactorEvent } from "./two-factor";
import { acceptedTerms } from "../test-utils/auth-terms";

/**
 * 2FA (Faza 20c) pe Postgres și Redis reale, prin handlerul HTTP al better-auth (aceeași cale ca `/api/auth/*`), cu un
 * «browser» minimal care ține cookie-urile.
 */
const db = getDb();
const redis = new Redis(process.env["REDIS_URL"] ?? "redis://localhost:6379");
const RUN = randomBytes(4).toString("hex");
const TERMS = await acceptedTerms();
const BASE = "http://localhost:3000";
const STORE = "Magazin de test";
const userIds: string[] = [];
let roleId = "";
let createdPermission = false;

const rand = () => randomBytes(18).toString("base64url");

function makeAuth(
  options: { settings?: Partial<AuthSettings>; required?: boolean; failAudit?: boolean } = {},
) {
  const settings = authSettings({ requireEmailVerification: false, ...options.settings });
  const events: TwoFactorEvent[] = [];
  const alerts: { email: string; lockoutMinutes: number }[] = [];
  const resetTokens: string[] = [];
  const passwordLocks: { userId: string; lockoutMinutes: number }[] = [];
  const authEvents: AuthEvent[] = [];
  const required = { value: options.required ?? false };
  const secret = randomBytes(32).toString("base64");
  const guard = new AuthGuard(new MemoryCounterStore(), settings);
  const auth = createAuth({
    db,
    guard,
    secondaryStorage: createRedisSecondaryStorage(redis),
    appUrl: BASE,
    secret,
    isProduction: false,
    settings,
    totpIssuer: async () => STORE,
    isTwoFactorRequired: async () => required.value,
    onAuthEvent: (event) => {
      if (options.failAudit) throw new Error("jurnalul e indisponibil");
      authEvents.push(event);
    },
    onSessionPasswordLock: (lock) => {
      passwordLocks.push(lock);
    },
    onTwoFactorEvent: (event) => {
      events.push(event);
    },
    email: {
      sendVerification: async () => undefined,
      sendPasswordReset: async ({ token }) => {
        resetTokens.push(token);
      },
      sendTwoFactorLockAlert: async ({ email, lockoutMinutes }) => {
        alerts.push({ email, lockoutMinutes });
      },
    },
  });
  return { auth, guard, events, alerts, resetTokens, passwordLocks, authEvents, required, secret };
}
type Setup = ReturnType<typeof makeAuth>;

interface Reply {
  status: number;
  body: Record<string, unknown> | null;
  /** Valorile cookie-urilor de sesiune puse de răspuns (și cele șterse apoi în același răspuns). */
  sessionCookies: string[];
}

function parseBody(text: string): Reply["body"] {
  try {
    return JSON.parse(text) as Reply["body"];
  } catch {
    return null;
  }
}

class Browser {
  readonly jar = new Map<string, string>();
  constructor(private readonly setup: Setup) {}

  async request(method: "GET" | "POST", path: string, body?: unknown): Promise<Reply> {
    const headers = new Headers({ origin: BASE });
    if (this.jar.size > 0) {
      headers.set("cookie", [...this.jar].map(([name, value]) => `${name}=${value}`).join("; "));
    }
    if (body !== undefined) headers.set("content-type", "application/json");
    const response = await this.setup.auth.handler(
      new Request(`${BASE}/api/auth${path}`, {
        method,
        headers,
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
    );
    const sessionCookies: string[] = [];
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(";");
      const at = pair!.indexOf("=");
      const name = pair!.slice(0, at);
      const value = pair!.slice(at + 1);
      if (name.endsWith("session_token") && value) sessionCookies.push(`${name}=${value}`);
      const expired = attributes.some((a) => a.trim().toLowerCase() === "max-age=0");
      if (expired || !value) this.jar.delete(name);
      else this.jar.set(name, value);
    }
    const text = await response.text();
    return { status: response.status, body: parseBody(text), sessionCookies };
  }

  post(path: string, body: unknown = {}) {
    return this.request("POST", path, body);
  }

  /** Utilizatorul sesiunii curente, sau `null`. */
  async whoami(): Promise<string | null> {
    const reply = await this.request("GET", "/get-session");
    return (reply.body?.["user"] as { id?: string } | undefined)?.id ?? null;
  }
}

/** Sesiunea dintr-un cookie anume, fără restul «browserului». */
async function userOfCookie(setup: Setup, cookie: string): Promise<unknown> {
  const response = await setup.auth.handler(
    new Request(`${BASE}/api/auth/get-session`, { headers: { origin: BASE, cookie } }),
  );
  return response.json().catch(() => null);
}

interface Account {
  id: string;
  email: string;
  password: string;
}

async function newAccount(setup: Setup, admin: boolean): Promise<Account> {
  const email = `tfa-${RUN}-${userIds.length}@test.invalid`;
  const password = rand();
  const created = await setup.auth.api.signUpEmail({
    body: { ...TERMS, email, password, name: "Test" },
  });
  userIds.push(created.user.id);
  if (admin) await db.userRole.create({ data: { userId: created.user.id, roleId } });
  return { id: created.user.id, email, password };
}

async function signIn(setup: Setup, account: Account, browser = new Browser(setup)) {
  const reply = await browser.post("/sign-in/email", {
    email: account.email,
    password: account.password,
  });
  return { browser, reply };
}

/** Cont de administrare cu 2FA activată; `browser` are sesiunea cu care a activat. */
async function enrolled(setup: Setup) {
  const account = await newAccount(setup, true);
  const { browser } = await signIn(setup, account);
  const start = await browser.post("/two-factor/enable", { password: account.password });
  expect(start.status).toBe(200);
  const secret = totpSecretFromUri(start.body!["totpURI"] as string);
  const backupCodes = start.body!["backupCodes"] as string[];
  const done = await browser.post("/two-factor/verify-totp", { code: totpCodeNow(secret) });
  expect(done.status).toBe(200);
  return { account, browser, secret, backupCodes };
}

/** Un cod care trece: pașii deja folosiți se uită (testul de refolosire NU trece prin aici). */
async function freshCode(account: Account, secret: string): Promise<string> {
  await db.twoFactor.update({ where: { userId: account.id }, data: { lastTotpStep: null } });
  return totpCodeNow(secret);
}

const wrongCode = (secret: string): string => {
  const near = new Set([-2, -1, 0, 1, 2].map((offset) => totpCodeNow(secret, offset)));
  let value = 0;
  while (near.has(String(value).padStart(6, "0"))) value++;
  return String(value).padStart(6, "0");
};

beforeAll(async () => {
  await redis.ping();
  const existing = await db.permission.findUnique({ where: { key: "admin.access" } });
  createdPermission = !existing;
  const permission =
    existing ??
    (await db.permission.create({ data: { key: "admin.access", description: "test" } }));
  const role = await db.role.create({
    data: {
      key: `tfa-${RUN}`,
      name: `Rol 2FA ${RUN}`,
      permissions: { create: [{ permissionId: permission.id }] },
    },
  });
  roleId = role.id;
});

afterAll(async () => {
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.role.deleteMany({ where: { id: roleId } });
  if (createdPermission) await db.permission.deleteMany({ where: { key: "admin.access" } });
  await db.$disconnect();
  redis.disconnect();
});

describe("activarea 2FA", () => {
  it("un client fără acces în administrare nu o poate activa", async () => {
    const setup = makeAuth();
    const account = await newAccount(setup, false);
    const { browser } = await signIn(setup, account);
    const reply = await browser.post("/two-factor/enable", { password: account.password });
    expect(reply.status).toBe(403);
    expect(reply.body).toMatchObject({ code: "TWO_FACTOR_ADMIN_ONLY" });
    expect(await db.twoFactor.count({ where: { userId: account.id } })).toBe(0);
  });

  it("cere parola, pune numele magazinului în aplicație și ține secretul și codurile criptate", async () => {
    const setup = makeAuth();
    const account = await newAccount(setup, true);
    const { browser } = await signIn(setup, account);

    expect((await browser.post("/two-factor/enable", { password: rand() })).status).toBe(400);
    const start = await browser.post("/two-factor/enable", {
      password: account.password,
      issuer: "Altcineva",
    });
    const uri = new URL(start.body!["totpURI"] as string);
    expect(uri.searchParams.get("issuer")).toBe(STORE);
    const secret = totpSecretFromUri(uri.toString());
    const backupCodes = start.body!["backupCodes"] as string[];
    expect(backupCodes).toHaveLength(10);

    const row = await db.twoFactor.findUniqueOrThrow({ where: { userId: account.id } });
    expect(row.verified).toBe(false);
    for (const plain of [secret, uri.searchParams.get("secret")!, ...backupCodes]) {
      expect(row.secret).not.toContain(plain);
      expect(row.backupCodes).not.toContain(plain);
    }
    const user = await db.user.findUniqueOrThrow({ where: { id: account.id } });
    expect(user.twoFactorEnabled).toBe(false);
  });

  it("pe un cont care are deja 2FA, parola nu ajunge ca să schimbe secretul (ar fi o dezactivare fără cod)", async () => {
    const setup = makeAuth();
    const { account, browser } = await enrolled(setup);
    const before = await db.twoFactor.findUniqueOrThrow({ where: { userId: account.id } });
    const again = await browser.post("/two-factor/enable", { password: account.password });
    expect(again.status).toBe(400);
    expect(again.body).toMatchObject({ code: "TOTP_ALREADY_ENABLED" });
    const after = await db.twoFactor.findUniqueOrThrow({ where: { userId: account.id } });
    expect(after.secret).toBe(before.secret);
    expect(after.backupCodes).toBe(before.backupCodes);
  });

  it("se activează doar cu un cod corect și închide celelalte sesiuni", async () => {
    const setup = makeAuth();
    const account = await newAccount(setup, true);
    const { browser: other } = await signIn(setup, account);
    const { browser } = await signIn(setup, account);
    const start = await browser.post("/two-factor/enable", { password: account.password });
    const secret = totpSecretFromUri(start.body!["totpURI"] as string);

    const wrong = await browser.post("/two-factor/verify-totp", { code: wrongCode(secret) });
    expect(wrong.status).toBe(401);
    expect((await db.user.findUniqueOrThrow({ where: { id: account.id } })).twoFactorEnabled).toBe(
      false,
    );
    expect(await other.whoami()).toBe(account.id);
    expect(setup.events).toEqual([]);

    const done = await browser.post("/two-factor/verify-totp", { code: totpCodeNow(secret) });
    expect(done.status).toBe(200);
    expect((await db.user.findUniqueOrThrow({ where: { id: account.id } })).twoFactorEnabled).toBe(
      true,
    );
    expect(await browser.whoami()).toBe(account.id);
    expect(await other.whoami()).toBeNull();
    expect(await db.session.count({ where: { userId: account.id } })).toBe(1);
    expect(setup.events).toEqual([{ type: "enabled", userId: account.id }]);
  });
});

describe("conectarea cu 2FA", () => {
  it("parola singură nu dă nicio sesiune", async () => {
    const setup = makeAuth();
    const { account } = await enrolled(setup);
    const before = await db.session.count({ where: { userId: account.id } });
    const { browser, reply } = await signIn(setup, account);
    expect(reply.body).toMatchObject({ twoFactorRedirect: true });
    expect(reply.body).not.toHaveProperty("token");
    for (const cookie of reply.sessionCookies) {
      expect(await userOfCookie(setup, cookie)).toBeNull();
    }
    expect(await browser.whoami()).toBeNull();
    expect(await db.session.count({ where: { userId: account.id } })).toBe(before);
  });

  it("codul greșit nu dă sesiune, codul corect da", async () => {
    const setup = makeAuth();
    const { account, secret } = await enrolled(setup);
    const { browser } = await signIn(setup, account);
    const wrong = await browser.post("/two-factor/verify-totp", { code: wrongCode(secret) });
    expect(wrong.status).toBe(401);
    expect(wrong.body).toMatchObject({ code: "INVALID_CODE" });
    expect(await browser.whoami()).toBeNull();
    const code = await freshCode(account, secret);
    expect((await browser.post("/two-factor/verify-totp", { code })).status).toBe(200);
    expect(await browser.whoami()).toBe(account.id);
  });

  it("un cod folosit nu mai merge a doua oară, și nici unul mai vechi", async () => {
    const setup = makeAuth();
    const { account, secret } = await enrolled(setup);
    const code = await freshCode(account, secret);
    const older = totpCodeNow(secret, -1);
    const first = await signIn(setup, account);
    expect((await first.browser.post("/two-factor/verify-totp", { code })).status).toBe(200);

    for (const reused of [code, older]) {
      const second = await signIn(setup, account);
      const reply = await second.browser.post("/two-factor/verify-totp", { code: reused });
      expect(reply.status).toBe(401);
      expect(await second.browser.whoami()).toBeNull();
    }
  });

  it("două conectări simultane cu același cod: reușește una singură", async () => {
    const setup = makeAuth();
    const { account, secret } = await enrolled(setup);
    const browsers = await Promise.all(
      Array.from({ length: 4 }, async () => (await signIn(setup, account)).browser),
    );
    const code = await freshCode(account, secret);
    const replies = await Promise.all(
      browsers.map((browser) => browser.post("/two-factor/verify-totp", { code })),
    );
    expect(replies.filter((reply) => reply.status === 200)).toHaveLength(1);
  });

  it("un cod de rezervă merge o singură dată și se notează în jurnal", async () => {
    const setup = makeAuth();
    const { account, backupCodes } = await enrolled(setup);
    setup.events.length = 0;
    const first = await signIn(setup, account);
    const code = backupCodes[0]!;
    expect((await first.browser.post("/two-factor/verify-backup-code", { code })).status).toBe(200);
    expect(await first.browser.whoami()).toBe(account.id);
    expect(setup.events).toEqual([{ type: "backup_code_used", userId: account.id }]);

    const second = await signIn(setup, account);
    const reply = await second.browser.post("/two-factor/verify-backup-code", { code });
    expect(reply.status).toBe(401);
    expect(await second.browser.whoami()).toBeNull();
  });

  it("același cod de rezervă trimis simultan din conectări diferite: o singură sesiune", async () => {
    const setup = makeAuth();
    const { account, backupCodes } = await enrolled(setup);
    const before = await db.session.count({ where: { userId: account.id } });
    const browsers = await Promise.all(
      Array.from({ length: 4 }, async () => (await signIn(setup, account)).browser),
    );
    const replies = await Promise.all(
      browsers.map((browser) =>
        browser.post("/two-factor/verify-backup-code", { code: backupCodes[1] }),
      ),
    );
    expect(replies.filter((reply) => reply.status === 200)).toHaveLength(1);
    expect(await db.session.count({ where: { userId: account.id } })).toBe(before + 1);
  });

  it("`disableSession` nu consumă un cod de rezervă fără conectare", async () => {
    const setup = makeAuth();
    const { account, backupCodes } = await enrolled(setup);
    const { browser } = await signIn(setup, account);
    const reply = await browser.post("/two-factor/verify-backup-code", {
      code: backupCodes[0],
      disableSession: true,
    });
    expect(reply.status).toBe(200);
    expect(await browser.whoami()).toBe(account.id);
  });
});

describe("paza de încercări", () => {
  it("după loginMaxAttempts coduri greșite contul se blochează, chiar și pentru codul corect, cu audit și email", async () => {
    const setup = makeAuth({ settings: { loginMaxAttempts: 3, lockoutMinutes: 15 } });
    const { account, secret, backupCodes } = await enrolled(setup);
    setup.events.length = 0;
    // fiecare încercare dintr-o conectare NOUĂ: blocarea e a contului, nu a provocării
    for (let i = 0; i < 3; i++) {
      const { browser } = await signIn(setup, account);
      const reply = await browser.post("/two-factor/verify-totp", { code: wrongCode(secret) });
      expect(reply.status).toBe(401);
    }
    const { browser } = await signIn(setup, account);
    const code = await freshCode(account, secret);
    expect((await browser.post("/two-factor/verify-totp", { code })).status).toBe(429);
    const backup = await browser.post("/two-factor/verify-backup-code", { code: backupCodes[0] });
    expect(backup.status).toBe(429);
    expect(await browser.whoami()).toBeNull();
    expect(setup.events).toEqual([{ type: "locked", userId: account.id, lockoutMinutes: 15 }]);
    expect(setup.alerts).toEqual([{ email: account.email, lockoutMinutes: 15 }]);
  });

  it("o rafală de coduri greșite trimise simultan ajunge la verificare de cel mult loginMaxAttempts ori", async () => {
    const setup = makeAuth({ settings: { loginMaxAttempts: 3 } });
    const { account, secret } = await enrolled(setup);
    const browsers = await Promise.all(
      Array.from({ length: 10 }, async () => (await signIn(setup, account)).browser),
    );
    const code = wrongCode(secret);
    const statuses = await Promise.all(
      browsers.map(async (b) => (await b.post("/two-factor/verify-totp", { code })).status),
    );
    expect(statuses.filter((status) => status === 401)).toHaveLength(3);
    expect(statuses.filter((status) => status === 429)).toHaveLength(7);
  });

  it("codurile de rezervă greșite se numără la fel", async () => {
    const setup = makeAuth({ settings: { loginMaxAttempts: 2 } });
    const { account, backupCodes } = await enrolled(setup);
    setup.events.length = 0;
    for (let i = 0; i < 2; i++) {
      const { browser } = await signIn(setup, account);
      const reply = await browser.post("/two-factor/verify-backup-code", { code: "gresit-gresit" });
      expect(reply.status).toBe(401);
    }
    const { browser } = await signIn(setup, account);
    const reply = await browser.post("/two-factor/verify-backup-code", { code: backupCodes[0] });
    expect(reply.status).toBe(429);
    expect(setup.events.map((event) => event.type)).toEqual(["locked"]);
  });
});

describe("celelalte căi nu dau sesiune fără cod", () => {
  it("rutele închise răspund 404", async () => {
    const setup = makeAuth();
    const { browser } = await enrolled(setup);
    for (const path of [
      "/two-factor/get-totp-uri",
      "/two-factor/send-otp",
      "/two-factor/verify-otp",
      "/change-email",
      "/sign-in/username",
      "/sign-in/phone-number",
    ]) {
      expect((await browser.post(path, {})).status, path).toBe(404);
    }
    expect((await browser.request("GET", "/verify-email?token=x")).status).toBe(404);
  });

  it("autentificarea cu un furnizor extern nu are niciun furnizor", async () => {
    const setup = makeAuth();
    const browser = new Browser(setup);
    const reply = await browser.post("/sign-in/social", { provider: "google" });
    expect(reply.status).toBeGreaterThanOrEqual(400);
    expect(reply.sessionCookies).toEqual([]);
  });

  it("înregistrarea cu emailul unui cont cu 2FA nu dă sesiune", async () => {
    const setup = makeAuth();
    const { account } = await enrolled(setup);
    const browser = new Browser(setup);
    const reply = await browser.post("/sign-up/email", {
      ...TERMS,
      email: account.email,
      password: account.password,
      name: "Altul",
    });
    expect(reply.status).toBeGreaterThanOrEqual(400);
    expect(await browser.whoami()).toBeNull();
  });

  it("resetarea parolei nu dă sesiune, iar conectarea cere în continuare codul", async () => {
    const setup = makeAuth();
    const { account } = await enrolled(setup);
    const browser = new Browser(setup);
    await browser.post("/request-password-reset", { email: account.email });
    const next = rand();
    const reset = await browser.post("/reset-password", {
      token: setup.resetTokens.at(-1),
      newPassword: next,
    });
    expect(reset.status).toBe(200);
    expect(reset.sessionCookies).toEqual([]);
    const { reply } = await signIn(setup, { ...account, password: next });
    expect(reply.body).toMatchObject({ twoFactorRedirect: true });
  });

  it("orice altă creare de sesiune e refuzată pentru un cont cu 2FA, dar nu pentru unul fără", async () => {
    const setup = makeAuth();
    const { account } = await enrolled(setup);
    const plain = await newAccount(setup, false);
    const context = await setup.auth.$context;
    const before = await db.session.count({ where: { userId: account.id } });
    await expect(context.internalAdapter.createSession(account.id)).resolves.toBeNull();
    expect(await db.session.count({ where: { userId: account.id } })).toBe(before);
    await expect(context.internalAdapter.createSession(plain.id)).resolves.not.toBeNull();
  });

  it("schimbarea parolei păstrează sesiunea celui care o schimbă", async () => {
    const setup = makeAuth();
    const { account, browser } = await enrolled(setup);
    const reply = await browser.post("/change-password", {
      currentPassword: account.password,
      newPassword: rand(),
    });
    expect(reply.status).toBe(200);
    expect(await browser.whoami()).toBe(account.id);
  });
});

describe("dezactivarea și codurile de rezervă", () => {
  it("dezactivarea cere parola ȘI un cod", async () => {
    const setup = makeAuth();
    const { account, browser, secret } = await enrolled(setup);
    setup.events.length = 0;
    const onlyPassword = await browser.post("/two-factor/disable", { password: account.password });
    expect(onlyPassword.status).toBe(401);
    const badCode = await browser.post("/two-factor/disable", {
      password: account.password,
      code: wrongCode(secret),
    });
    expect(badCode.status).toBe(401);
    const badPassword = await browser.post("/two-factor/disable", {
      password: rand(),
      code: await freshCode(account, secret),
    });
    expect(badPassword.status).toBe(400);
    expect(await db.twoFactor.count({ where: { userId: account.id } })).toBe(1);
    expect(setup.events).toEqual([]);

    const done = await browser.post("/two-factor/disable", {
      password: account.password,
      code: await freshCode(account, secret),
    });
    expect(done.status).toBe(200);
    expect(await db.twoFactor.count({ where: { userId: account.id } })).toBe(0);
    expect(setup.events).toEqual([{ type: "disabled", userId: account.id }]);
    const { reply } = await signIn(setup, account);
    expect(reply.body).not.toHaveProperty("twoFactorRedirect");
  });

  it("dezactivarea merge și cu un cod de rezervă (telefon pierdut)", async () => {
    const setup = makeAuth();
    const { account, browser, backupCodes } = await enrolled(setup);
    const done = await browser.post("/two-factor/disable", {
      password: account.password,
      code: backupCodes[2],
    });
    expect(done.status).toBe(200);
  });

  it("cât timp 2FA e obligatorie, nu se poate dezactiva", async () => {
    const setup = makeAuth();
    const { account, browser, secret } = await enrolled(setup);
    setup.required.value = true;
    const reply = await browser.post("/two-factor/disable", {
      password: account.password,
      code: await freshCode(account, secret),
    });
    expect(reply.status).toBe(403);
    expect(reply.body).toMatchObject({ code: "TWO_FACTOR_REQUIRED" });
    expect(await db.twoFactor.count({ where: { userId: account.id } })).toBe(1);
  });

  it("codurile noi cer parola și le anulează pe cele vechi", async () => {
    const setup = makeAuth();
    const { account, browser, backupCodes } = await enrolled(setup);
    setup.events.length = 0;
    const refused = await browser.post("/two-factor/generate-backup-codes", { password: rand() });
    expect(refused.status).toBe(400);
    const reply = await browser.post("/two-factor/generate-backup-codes", {
      password: account.password,
    });
    const next = reply.body!["backupCodes"] as string[];
    expect(next).toHaveLength(10);
    expect(setup.events).toEqual([{ type: "backup_codes_regenerated", userId: account.id }]);
    const { browser: other } = await signIn(setup, account);
    const old = await other.post("/two-factor/verify-backup-code", { code: backupCodes[0] });
    expect(old.status).toBe(401);
    const fresh = await other.post("/two-factor/verify-backup-code", { code: next[0] });
    expect(fresh.status).toBe(200);
  });
});

describe("dispozitivul de încredere", () => {
  /** Conectare cu bifa «ține minte dispozitivul»; întoarce «browserul» ieșit din cont, cu cookie-ul de încredere. */
  async function trusted(setup: Setup) {
    const made = await enrolled(setup);
    const { browser } = await signIn(setup, made.account);
    const done = await browser.post("/two-factor/verify-totp", {
      code: await freshCode(made.account, made.secret),
      trustDevice: true,
    });
    expect(done.status).toBe(200);
    await browser.post("/sign-out");
    return { ...made, device: browser };
  }

  const asksForCode = async (setup: Setup, account: Account, device: Browser) => {
    const { reply } = await signIn(setup, account, device);
    return reply.body?.["twoFactorRedirect"] === true;
  };

  it("fără bifă se cere codul la fiecare conectare; cu bifă, nu", async () => {
    const setup = makeAuth();
    const { account, device } = await trusted(setup);
    expect(await asksForCode(setup, account, device)).toBe(false);
    expect(await device.whoami()).toBe(account.id);
    expect(await asksForCode(setup, account, new Browser(setup))).toBe(true);
  });

  it("cele 30 de zile se numără de la introducerea codului, nu se prelungesc la fiecare conectare", async () => {
    const setup = makeAuth();
    const { account, device } = await trusted(setup);
    const context = await setup.auth.$context;
    const identifierOf = () => {
      const [, value] = [...device.jar].find(([name]) => name.endsWith("trust_device"))!;
      return decodeURIComponent(value).split("!")[1]!.split(".")[0]!;
    };
    const soon = new Date(Date.now() + 3_600_000);
    await context.internalAdapter.updateVerificationByIdentifier(identifierOf(), {
      expiresAt: soon,
    });
    const before = identifierOf();
    expect(await asksForCode(setup, account, device)).toBe(false);
    expect(identifierOf()).not.toBe(before);
    const record = await context.internalAdapter.findVerificationValue(identifierOf());
    expect(new Date(record!.expiresAt).getTime()).toBeLessThanOrEqual(soon.getTime());
  });

  it("se anulează la schimbarea parolei", async () => {
    const setup = makeAuth();
    const { account, device, secret } = await trusted(setup);
    const { browser } = await signIn(setup, account);
    await browser.post("/two-factor/verify-totp", { code: await freshCode(account, secret) });
    const next = rand();
    await browser.post("/change-password", {
      currentPassword: account.password,
      newPassword: next,
    });
    expect(await asksForCode(setup, { ...account, password: next }, device)).toBe(true);
  });

  it("se anulează la resetarea parolei", async () => {
    const setup = makeAuth();
    const { account, device } = await trusted(setup);
    const browser = new Browser(setup);
    await browser.post("/request-password-reset", { email: account.email });
    const next = rand();
    await browser.post("/reset-password", { token: setup.resetTokens.at(-1), newPassword: next });
    expect(await asksForCode(setup, { ...account, password: next }, device)).toBe(true);
  });

  it("se anulează la «închide toate sesiunile»", async () => {
    const setup = makeAuth();
    const { account, device, secret } = await trusted(setup);
    const { browser } = await signIn(setup, account);
    await browser.post("/two-factor/verify-totp", { code: await freshCode(account, secret) });
    expect((await browser.post("/revoke-sessions")).status).toBe(200);
    expect(await asksForCode(setup, account, device)).toBe(true);
  });

  it("se anulează după dezactivare și reactivare", async () => {
    const setup = makeAuth();
    const { account, device, secret } = await trusted(setup);
    const { browser } = await signIn(setup, account);
    await browser.post("/two-factor/verify-totp", { code: await freshCode(account, secret) });
    await browser.post("/two-factor/disable", {
      password: account.password,
      code: await freshCode(account, secret),
    });
    const start = await browser.post("/two-factor/enable", { password: account.password });
    const next = totpSecretFromUri(start.body!["totpURI"] as string);
    await browser.post("/two-factor/verify-totp", { code: totpCodeNow(next) });
    expect(await asksForCode(setup, account, device)).toBe(true);
  });
});

describe("cheia aplicației schimbată (sau copie restaurată cu altă cheie)", () => {
  it("codul nu se poate verifica și se spune limpede, fără sesiune și fără să consume încercări", async () => {
    const setup = makeAuth({ settings: { loginMaxAttempts: 2 } });
    const { account, secret, backupCodes } = await enrolled(setup);
    const other = makeAuth({ settings: { loginMaxAttempts: 2 } });
    for (let i = 0; i < 4; i++) {
      const { browser } = await signIn(other, account);
      const reply =
        i % 2 === 0
          ? await browser.post("/two-factor/verify-totp", {
              code: await freshCode(account, secret),
            })
          : await browser.post("/two-factor/verify-backup-code", { code: backupCodes[0] });
      expect(reply.body).toMatchObject({ code: "TWO_FACTOR_UNREADABLE" });
      expect(await browser.whoami()).toBeNull();
    }
    expect(other.events).toEqual([]);
  });
});

/**
 * Faza 22, reparații (FINISAJE, C-42): parola cerută DINTR-O SESIUNE deschisă (schimbarea parolei, pornirea 2FA, coduri de rezervă noi,
 * dezactivare) are aceeași limită ca un cod de la al doilea factor. Cine are doar sesiunea nu mai poate ghici parola.
 */
describe("limita de încercări de parolă dintr-o sesiune deschisă", () => {
  const MAX = 3;
  const limited = () => makeAuth({ settings: { loginMaxAttempts: MAX } });

  const change = (browser: Browser, currentPassword: string, newPassword = rand()) =>
    browser.post("/change-password", { currentPassword, newPassword });

  async function signedIn(setup: Setup, admin = false) {
    const account = await newAccount(setup, admin);
    const { browser } = await signIn(setup, account);
    return { account, browser };
  }

  async function wrongTimes(times: number, attempt: () => Promise<Reply>) {
    const statuses: number[] = [];
    for (let i = 0; i < times; i++) statuses.push((await attempt()).status);
    return statuses;
  }

  it("schimbarea parolei: după prea multe parole greșite se refuză și parola corectă, fără schimbare", async () => {
    const setup = limited();
    const { account, browser } = await signedIn(setup);
    expect(await wrongTimes(MAX, () => change(browser, rand()))).toEqual([400, 400, 400]);
    const blocked = await change(browser, account.password);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({ code: "AUTH_RATE_LIMITED" });
    // parola nu s-a schimbat, iar conectarea (alt contor) nu e atinsă
    expect((await signIn(setup, account)).reply.status).toBe(200);
  });

  it("pornirea 2FA: aceeași limită, și pe calea din acțiunea de server", async () => {
    const setup = limited();
    const { account, browser } = await signedIn(setup, true);
    const enable = (password: string) => browser.post("/two-factor/enable", { password });
    expect(await wrongTimes(MAX, () => enable(rand()))).toEqual([400, 400, 400]);
    expect((await enable(account.password)).status).toBe(429);
    expect(await db.twoFactor.count({ where: { userId: account.id } })).toBe(0);
    const headers = new Headers({
      origin: BASE,
      cookie: [...browser.jar].map(([name, value]) => `${name}=${value}`).join("; "),
    });
    await expect(
      setup.auth.api.enableTwoFactor({ body: { password: account.password }, headers }),
    ).rejects.toMatchObject({ statusCode: 429 });
  });

  it("codurile de rezervă noi: aceeași limită; codurile vechi rămân", async () => {
    const setup = limited();
    const { account, browser } = await enrolled(setup);
    const before = await db.twoFactor.findUniqueOrThrow({ where: { userId: account.id } });
    const generate = (password: string) =>
      browser.post("/two-factor/generate-backup-codes", { password });
    expect(await wrongTimes(MAX, () => generate(rand()))).toEqual([400, 400, 400]);
    expect((await generate(account.password)).status).toBe(429);
    const after = await db.twoFactor.findUniqueOrThrow({ where: { userId: account.id } });
    expect(after.backupCodes).toBe(before.backupCodes);
  });

  it("dezactivarea cu un cod de rezervă valid nu dă încercări nelimitate de parolă", async () => {
    const setup = limited();
    const { account, browser, backupCodes } = await enrolled(setup);
    const disable = (password: string) =>
      browser.post("/two-factor/disable", { password, code: backupCodes[0] });
    expect(await wrongTimes(MAX, () => disable(rand()))).toEqual([400, 400, 400]);
    expect((await disable(account.password)).status).toBe(429);
    expect(await db.twoFactor.count({ where: { userId: account.id } })).toBe(1);
  });

  it("contorul e al contului, comun tuturor căilor", async () => {
    const setup = limited();
    const { account, browser } = await signedIn(setup, true);
    expect((await change(browser, rand())).status).toBe(400);
    expect((await change(browser, rand())).status).toBe(400);
    expect((await browser.post("/two-factor/enable", { password: rand() })).status).toBe(400);
    expect((await change(browser, account.password)).status).toBe(429);
  });

  it("o parolă corectă golește contorul; alt cont nu e atins", async () => {
    const setup = limited();
    const first = await signedIn(setup);
    const second = await signedIn(setup);
    await wrongTimes(MAX - 1, () => change(first.browser, rand()));
    const next = rand();
    expect((await change(first.browser, first.account.password, next)).status).toBe(200);
    expect(await wrongTimes(MAX - 1, () => change(first.browser, rand()))).toEqual([400, 400]);
    expect((await change(first.browser, next)).status).toBe(200);
    await wrongTimes(MAX, () => change(first.browser, rand()));
    expect((await change(second.browser, second.account.password)).status).toBe(200);
  });

  it("o rafală de cereri simultane nu trece de limită", async () => {
    const setup = limited();
    const { browser } = await signedIn(setup);
    const statuses = await Promise.all(
      Array.from({ length: 12 }, async () => (await change(browser, rand())).status),
    );
    expect(statuses.filter((status) => status === 400)).toHaveLength(MAX);
    expect(statuses.filter((status) => status === 429)).toHaveLength(12 - MAX);
  });

  it("«admin:unlock» ridică și această blocare", async () => {
    const setup = limited();
    const { account, browser } = await signedIn(setup);
    await wrongTimes(MAX, () => change(browser, rand()));
    expect((await change(browser, account.password)).status).toBe(429);
    await setup.guard.unlock(account.email);
    expect((await change(browser, account.password)).status).toBe(200);
  });

  it("blocarea se anunță o singură dată, doar pentru parole greșite", async () => {
    const setup = limited();
    const { account, browser } = await signedIn(setup);
    await wrongTimes(MAX - 1, () => change(browser, rand()));
    // o parolă nouă prea scurtă e alt refuz: nu blochează contul
    expect((await change(browser, account.password, "scurt")).status).toBe(400);
    expect(setup.passwordLocks).toEqual([]);

    const other = await signedIn(setup);
    await wrongTimes(MAX + 2, () => change(other.browser, rand()));
    expect(setup.passwordLocks).toEqual([
      { userId: other.account.id, lockoutMinutes: expect.any(Number) },
    ]);
    expect(setup.passwordLocks[0]!.lockoutMinutes).toBeGreaterThan(0);
  });

  it("verificarea parolei din better-auth, nefolosită de aplicație, e închisă", async () => {
    const setup = limited();
    const { account, browser } = await signedIn(setup);
    expect((await browser.post("/verify-password", { password: account.password })).status).toBe(
      404,
    );
  });
});

/** C-38: conectarea, schimbarea și resetarea parolei ajung în jurnal, fără parole sau tokenuri. */
describe("evenimentele de cont pentru jurnal (C-38)", () => {
  const mine = (setup: Setup, account: Account) =>
    setup.authEvents.filter((event) => event.userId === account.id);

  it("conectarea cu parolă se notează; o parolă greșită, nu", async () => {
    const setup = makeAuth();
    const account = await newAccount(setup, false);
    setup.authEvents.length = 0;
    const browser = new Browser(setup);
    const wrong = await browser.post("/sign-in/email", { email: account.email, password: rand() });
    expect(wrong.status).toBe(401);
    expect(mine(setup, account)).toEqual([]);
    await signIn(setup, account);
    expect(mine(setup, account)).toEqual([
      { type: "signed_in", userId: account.id, method: "password" },
    ]);
  });

  it("crearea unui cont care intră direct se notează ca atare", async () => {
    const setup = makeAuth();
    const account = await newAccount(setup, false);
    expect(mine(setup, account)).toEqual([
      { type: "signed_in", userId: account.id, method: "sign_up" },
    ]);
  });

  it("cont cu 2FA: parola singură nu e conectare; codul din aplicație sau cel de rezervă, da", async () => {
    const setup = makeAuth();
    const { account, secret, backupCodes } = await enrolled(setup);
    setup.authEvents.length = 0;

    const { browser, reply } = await signIn(setup, account);
    expect(reply.body?.["twoFactorRedirect"]).toBe(true);
    expect(mine(setup, account)).toEqual([]);
    const done = await browser.post("/two-factor/verify-totp", {
      code: await freshCode(account, secret),
    });
    expect(done.status).toBe(200);
    expect(mine(setup, account)).toEqual([
      { type: "signed_in", userId: account.id, method: "totp" },
    ]);

    setup.authEvents.length = 0;
    const second = await signIn(setup, account);
    await second.browser.post("/two-factor/verify-backup-code", { code: backupCodes[0] });
    expect(mine(setup, account)).toEqual([
      { type: "signed_in", userId: account.id, method: "backup_code" },
    ]);
  });

  it("activarea 2FA dintr-o sesiune deschisă nu e o conectare nouă", async () => {
    const setup = makeAuth();
    const account = await newAccount(setup, true);
    const { browser } = await signIn(setup, account);
    setup.authEvents.length = 0;
    const start = await browser.post("/two-factor/enable", { password: account.password });
    const secret = totpSecretFromUri(start.body!["totpURI"] as string);
    const done = await browser.post("/two-factor/verify-totp", { code: totpCodeNow(secret) });
    expect(done.status).toBe(200);
    expect(mine(setup, account)).toEqual([]);
  });

  it("schimbarea parolei se notează doar când reușește", async () => {
    const setup = makeAuth();
    const account = await newAccount(setup, false);
    const { browser } = await signIn(setup, account);
    setup.authEvents.length = 0;
    const next = rand();
    await browser.post("/change-password", { currentPassword: rand(), newPassword: next });
    expect(mine(setup, account)).toEqual([]);
    const done = await browser.post("/change-password", {
      currentPassword: account.password,
      newPassword: next,
    });
    expect(done.status).toBe(200);
    expect(mine(setup, account)).toEqual([{ type: "password_changed", userId: account.id }]);
  });

  it("resetarea parolei se notează doar când reușește, fără token sau parolă", async () => {
    const setup = makeAuth();
    const account = await newAccount(setup, false);
    await new Browser(setup).post("/request-password-reset", { email: account.email });
    const token = setup.resetTokens.at(-1)!;
    setup.authEvents.length = 0;
    await new Browser(setup).post("/reset-password", { token: "gresit", newPassword: rand() });
    expect(mine(setup, account)).toEqual([]);
    const next = rand();
    const done = await new Browser(setup).post("/reset-password", { token, newPassword: next });
    expect(done.status).toBe(200);
    expect(mine(setup, account)).toEqual([{ type: "password_reset", userId: account.id }]);
    const logged = JSON.stringify(setup.authEvents);
    for (const secret of [token, next, account.password]) expect(logged).not.toContain(secret);
  });

  it("un jurnal indisponibil nu strică nici conectarea, nici resetarea", async () => {
    const setup = makeAuth({ failAudit: true });
    const account = await newAccount(setup, false);
    const { reply, browser } = await signIn(setup, account);
    expect(reply.status).toBe(200);
    expect(await browser.whoami()).toBe(account.id);
    await new Browser(setup).post("/request-password-reset", { email: account.email });
    const done = await new Browser(setup).post("/reset-password", {
      token: setup.resetTokens.at(-1),
      newPassword: rand(),
    });
    expect(done.status).toBe(200);
  });

  it("rândul de audit: conturile de administrare cu email, clienții doar cu id; blocarea e a sistemului", async () => {
    const setup = makeAuth();
    const admin = await newAccount(setup, true);
    const client = await newAccount(setup, false);
    const rows: AuditInput[] = [];
    const audit = { record: async (row: AuditInput) => void rows.push(row) };
    await recordAuthEvent(audit, db, { type: "signed_in", userId: admin.id, method: "totp" });
    await recordAuthEvent(audit, db, { type: "password_reset", userId: client.id });
    await recordAuthEvent(audit, db, {
      type: "session_password_locked",
      userId: client.id,
      lockoutMinutes: 5,
    });
    expect(rows).toEqual([
      {
        actorId: admin.id,
        actorLabel: admin.email,
        action: "auth.signed_in",
        entity: "user",
        entityId: admin.id,
        after: { method: "totp" },
      },
      {
        actorId: client.id,
        actorLabel: null,
        action: "auth.password.reset",
        entity: "user",
        entityId: client.id,
      },
      {
        actorId: "system",
        actorLabel: "system",
        action: "auth.session_password_locked",
        entity: "user",
        entityId: client.id,
        after: { lockoutMinutes: 5 },
      },
    ]);
  });
});
