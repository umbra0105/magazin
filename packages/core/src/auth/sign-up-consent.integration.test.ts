import { randomBytes } from "node:crypto";
import { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { readCheckoutConsent, type CheckoutConsent } from "../orders/consent";
import { authSettings } from "../test-utils/auth-settings";
import { createAuth, type CreateAuthDeps } from "./auth";
import { AuthGuard } from "./auth-guard";
import { MemoryCounterStore } from "./counter-store";
import { createRedisSecondaryStorage } from "./redis-storage";

const db = getDb();
const redis = new Redis(process.env["REDIS_URL"] ?? "redis://localhost:6379");
const RUN = randomBytes(4).toString("hex");
const emails: string[] = [];

function makeAuth(overrides: Partial<CreateAuthDeps> = {}) {
  const settings = authSettings({ requireEmailVerification: false });
  return createAuth({
    guard: new AuthGuard(new MemoryCounterStore(), settings),
    db,
    secondaryStorage: createRedisSecondaryStorage(redis),
    appUrl: "http://localhost:3000",
    secret: randomBytes(32).toString("base64"),
    isProduction: false,
    settings,
    ...overrides,
  });
}

/** Email unic pe rulare; parolele sunt generate în memorie, nu apar în cod. */
function newUser() {
  const email = `consent-${RUN}-${emails.length}@test.invalid`;
  emails.push(email);
  return { email, password: randomBytes(18).toString("base64url"), name: "Client Test" };
}

const signUp = (auth: ReturnType<typeof makeAuth>, body: Record<string, unknown>) =>
  auth.api.signUpEmail({ body: body as { email: string; password: string; name: string } });

const failureCode = async (promise: Promise<unknown>): Promise<string | undefined> => {
  try {
    await promise;
  } catch (error) {
    return (error as { body?: { code?: string } }).body?.code;
  }
  return "NU_A_PICAT";
};

const stored = (email: string) =>
  db.user.findUniqueOrThrow({
    where: { email },
    select: { termsAcceptedAt: true, termsConsentText: true, termsConsentVersion: true },
  });

describe("acordul pentru Termeni și Confidențialitate la crearea contului", () => {
  let current: CheckoutConsent;

  beforeAll(async () => {
    await redis.ping();
    current = await readCheckoutConsent(db);
  });

  afterAll(async () => {
    await db.user.deleteMany({ where: { email: { in: emails } } });
    await db.$disconnect();
    redis.disconnect();
  });

  it.each([
    ["fără nimic", {}],
    ["cu bifa lipsă", { termsVersion: "provizoriu-1" }],
    ["cu bifa debifată", { acceptTerms: false }],
    ["cu bifa ca text", { acceptTerms: "true" }],
  ])("refuză contul %s și nu creează nimic", async (_name, extra) => {
    const u = newUser();
    expect(await failureCode(signUp(makeAuth(), { ...u, ...extra }))).toBe("TERMS_NOT_ACCEPTED");
    expect(await db.user.count({ where: { email: u.email } })).toBe(0);
  });

  it("refuză o versiune a acordului care nu mai e cea valabilă", async () => {
    const u = newUser();
    const body = { ...u, acceptTerms: true, termsVersion: "terms=999;privacy=999" };
    expect(await failureCode(signUp(makeAuth(), body))).toBe("TERMS_CHANGED");
    expect(await db.user.count({ where: { email: u.email } })).toBe(0);
  });

  it("salvează momentul, textul și versiunea de pe server, nu cele trimise de client", async () => {
    const u = newUser();
    const before = Date.now();
    await signUp(makeAuth(), {
      ...u,
      acceptTerms: true,
      termsVersion: current.version,
    });
    const row = await stored(u.email);
    expect(row.termsConsentText).toBe(current.text);
    expect(row.termsConsentVersion).toBe(current.version);
    expect(row.termsAcceptedAt?.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(row.termsAcceptedAt?.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it("leagă acordul de versiunile publicate, când există", async () => {
    const published: CheckoutConsent = {
      version: "terms=3;privacy=2",
      text: "Text cu versiuni",
      pages: { terms: 3, privacy: 2 },
      anyPublished: true,
    };
    const auth = makeAuth({ readSignUpConsent: async () => published });
    const u = newUser();
    await signUp(auth, { ...u, acceptTerms: true, termsVersion: published.version });
    const row = await stored(u.email);
    expect(row).toMatchObject({
      termsConsentText: "Text cu versiuni",
      termsConsentVersion: "terms=3;privacy=2",
    });
  });

  it("nu lasă clientul să scrie singur textul, versiunea sau momentul", async () => {
    const u = newUser();
    const body = {
      ...u,
      acceptTerms: true,
      termsVersion: current.version,
      termsConsentText: "text inventat",
      termsConsentVersion: "inventată",
    };
    // Better Auth refuză câmpurile `input: false`; dacă într-o versiune viitoare le-ar ignora, tot textul serverului rămâne.
    const outcome = await failureCode(signUp(makeAuth(), body));
    if (outcome === "NU_A_PICAT") {
      expect((await stored(u.email)).termsConsentText).toBe(current.text);
    } else {
      expect(await db.user.count({ where: { email: u.email } })).toBe(0);
    }
  });

  it("baza refuză o acceptare incompletă (una setată, una nulă)", async () => {
    const u = newUser();
    await signUp(makeAuth(), { ...u, acceptTerms: true, termsVersion: current.version });
    for (const data of [
      { termsAcceptedAt: null },
      { termsConsentText: null },
      { termsConsentVersion: null },
    ]) {
      await expect(db.user.update({ where: { email: u.email }, data })).rejects.toThrow();
    }
    await expect(
      db.user.update({
        where: { email: u.email },
        data: { termsAcceptedAt: null, termsConsentText: null, termsConsentVersion: null },
      }),
    ).resolves.toBeDefined();
  });
});
