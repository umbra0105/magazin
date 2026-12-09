import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { MARKETING_CONSENT_TEXT } from "@ecom/shared/marketing-constants";
import { ValidationError } from "@ecom/shared";
import { MemoryCounterStore } from "../auth/counter-store";
import { setMarketingConsent } from "../account/profile";
import { createCustomer } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { syncAccountConsent } from "./account-consent";
import { newsletterSettingsFrom, type NewsletterSettings } from "./newsletter-settings";
import { NewsletterService } from "./newsletter-service";
import { issueConfirmToken, issueNewsletterUnsubscribeToken } from "./newsletter-tokens";

/**
 * Faza 17c, serviciile newsletterului pe Postgres real: înscriere cu răspuns identic pentru orice adresă, dublu opt-in, dezabonare
 * care merge oricând, sincronizare cont ↔ abonat. Fiecare test rulează într-o tranzacție anulată; fără date de seed; ceas injectat.
 */
const db = getDb();
const APP_KEY = Buffer.alloc(32, 7).toString("base64");
const NOW = new Date(Date.now());
const hours = (h: number) => h * 3_600_000;
const CONFIRM = "marketing.newsletter_confirm";

afterAll(async () => {
  await db.$disconnect();
});

const email = (tag: string) =>
  `abonat-${tag}-${Math.random().toString(36).slice(2, 10)}@exemplu.test`;

interface Ctx {
  tx: TestTx;
  clock: { at: Date };
  pads: number[];
  settings: NewsletterSettings;
  service: NewsletterService;
  counter: MemoryCounterStore;
}

function makeCtx(tx: TestTx, over: Partial<NewsletterSettings> = {}, now: Date = NOW): Ctx {
  const clock = { at: now };
  const pads: number[] = [];
  const settings: NewsletterSettings = {
    ...newsletterSettingsFrom(new Map(), true),
    ...over,
  };
  const counter = new MemoryCounterStore(() => clock.at.getTime());
  const service = new NewsletterService({
    db: tx,
    counter,
    appKey: APP_KEY,
    now: () => clock.at,
    readSettings: async () => settings,
    pad: async (startedAtMs) => {
      pads.push(startedAtMs);
    },
  });
  return { tx, clock, pads, settings, service, counter };
}

const run = (fn: (ctx: Ctx) => Promise<void>, over: Partial<NewsletterSettings> = {}) =>
  inRolledBackTransaction(db, async (tx) => fn(makeCtx(tx, over)));

const FROM = { ip: "203.0.113.7" };
const signup = (ctx: Ctx, address: string, source: "footer" | "checkout" = "footer") =>
  ctx.service.subscribe({ email: address, source }, FROM);

const row = (tx: TestTx, address: string) =>
  tx.newsletterSubscriber.findUnique({ where: { email: address.trim().toLowerCase() } });
const confirmMails = (tx: TestTx, address: string) =>
  tx.emailDispatch.findMany({
    where: { template: CONFIRM, recipient: address.trim().toLowerCase() },
    orderBy: { createdAt: "asc" },
  });

describe("NewsletterService.subscribe: înscrierea din subsol sau de la comandă", () => {
  it("adresă nouă: abonat în așteptare, cu textul exact al acordului, și un email de confirmare în coadă", async () => {
    await run(async (ctx) => {
      const address = email("nou");
      expect(await signup(ctx, address, "checkout")).toEqual({ outcome: "accepted" });
      const saved = await row(ctx.tx, address);
      expect(saved).toMatchObject({
        status: "pending",
        source: "checkout",
        consentText: MARKETING_CONSENT_TEXT,
        confirmedAt: null,
        unsubscribedAt: null,
        userId: null,
      });
      expect(saved?.consentAt.getTime()).toBe(ctx.clock.at.getTime());
      expect(saved?.lastConfirmationSentAt?.getTime()).toBe(ctx.clock.at.getTime());
      const mails = await confirmMails(ctx.tx, address);
      expect(mails).toHaveLength(1);
      expect(mails[0]).toMatchObject({ audience: "customer", status: "queued" });
      expect(JSON.stringify(mails[0]?.data)).toContain(saved!.id);
    });
  });

  it("emailul se normalizează (majuscule, spații) și se salvează o singură dată", async () => {
    await run(async (ctx) => {
      const address = email("norm");
      await signup(ctx, `  ${address.toUpperCase()} `);
      await signup(ctx, address);
      expect(await ctx.tx.newsletterSubscriber.count({ where: { email: address } })).toBe(1);
    });
  });

  it("anti-enumerare: același răspuns pentru adresă nouă, în așteptare, confirmată sau dezabonată; același apel de răspuns", async () => {
    await run(async (ctx) => {
      const fresh = email("fresh");
      const pending = email("pending");
      const confirmed = email("confirmed");
      const gone = email("gone");
      await signup(ctx, pending);
      await ctx.tx.newsletterSubscriber.create({
        data: {
          email: confirmed,
          status: "confirmed",
          source: "footer",
          consentText: "t",
          consentAt: NOW,
          confirmedAt: NOW,
        },
      });
      await ctx.tx.newsletterSubscriber.create({
        data: {
          email: gone,
          status: "unsubscribed",
          source: "footer",
          consentText: "t",
          consentAt: NOW,
          unsubscribedAt: NOW,
        },
      });
      ctx.pads.length = 0;
      const answers = [];
      for (const address of [fresh, pending, confirmed, gone]) {
        answers.push(await signup(ctx, address));
      }
      expect(answers).toEqual([
        { outcome: "accepted" },
        { outcome: "accepted" },
        { outcome: "accepted" },
        { outcome: "accepted" },
      ]);
      // fiecare ramură trece prin aceeași așteptare de durată minimă (timpii nu trădează diferența)
      expect(ctx.pads).toHaveLength(4);
    });
  });

  it("nu se retrimite confirmarea în fereastra din setare; după ea, da, cu o cheie nouă în outbox", async () => {
    await run(async (ctx) => {
      const address = email("resend");
      await signup(ctx, address);
      // ceasul înaintează (cheia din outbox depinde de moment), dar rămânem în fereastra de retrimitere
      ctx.clock.at = new Date(NOW.getTime() + 60_000);
      await signup(ctx, address);
      expect(await confirmMails(ctx.tx, address)).toHaveLength(1);
      ctx.clock.at = new Date(NOW.getTime() + hours(ctx.settings.confirmationResendHours) + 1000);
      await signup(ctx, address);
      const mails = await confirmMails(ctx.tx, address);
      expect(mails).toHaveLength(2);
      expect(new Set(mails.map((m) => m.eventKey)).size).toBe(2);
    });
  });

  it("deja confirmat: nu se schimbă nimic și nu pleacă niciun email", async () => {
    await run(async (ctx) => {
      const address = email("deja");
      const created = await ctx.tx.newsletterSubscriber.create({
        data: {
          email: address,
          status: "confirmed",
          source: "account",
          consentText: "vechi",
          consentAt: new Date(NOW.getTime() - hours(100)),
          confirmedAt: new Date(NOW.getTime() - hours(99)),
        },
      });
      await signup(ctx, address);
      const after = await row(ctx.tx, address);
      expect(after).toMatchObject({ status: "confirmed", consentText: "vechi", source: "account" });
      expect(after?.updatedAt.getTime()).toBe(created.updatedAt.getTime());
      expect(await confirmMails(ctx.tx, address)).toHaveLength(0);
    });
  });

  it("dezabonat care se înscrie din nou: în așteptare, cu acord nou; confirmedAt rămâne (prima confirmare); email nou", async () => {
    await run(async (ctx) => {
      const address = email("reabonare");
      const firstConfirm = new Date(NOW.getTime() - hours(500));
      await ctx.tx.newsletterSubscriber.create({
        data: {
          email: address,
          status: "unsubscribed",
          source: "footer",
          consentText: "vechi",
          consentAt: new Date(NOW.getTime() - hours(400)),
          confirmedAt: firstConfirm,
          unsubscribedAt: new Date(NOW.getTime() - hours(300)),
        },
      });
      await signup(ctx, address, "checkout");
      const after = await row(ctx.tx, address);
      expect(after).toMatchObject({
        status: "pending",
        source: "checkout",
        consentText: MARKETING_CONSENT_TEXT,
        unsubscribedAt: null,
      });
      expect(after?.confirmedAt?.getTime()).toBe(firstConfirm.getTime());
      expect(after?.consentAt.getTime()).toBe(NOW.getTime());
      expect(await confirmMails(ctx.tx, address)).toHaveLength(1);
    });
  });

  it("flag oprit: nu se scrie nimic și nu pleacă nimic", async () => {
    await run(
      async (ctx) => {
        const address = email("flagoff");
        expect(await signup(ctx, address)).toEqual({ outcome: "disabled" });
        expect(await row(ctx.tx, address)).toBeNull();
        expect(await confirmMails(ctx.tx, address)).toHaveLength(0);
      },
      { featureOn: false },
    );
  });

  it("câmpul-capcană completat: nimic scris, răspuns de aceeași formă publică", async () => {
    await run(async (ctx) => {
      const address = email("trap");
      const result = await ctx.service.subscribe(
        { email: address, source: "footer", website: "http://spam.example" },
        FROM,
      );
      expect(result.outcome).toBe("trap");
      expect(await row(ctx.tx, address)).toBeNull();
    });
  });

  it("limita pe IP: peste prag, răspuns «limited» cu așteptarea; nimic scris", async () => {
    await run(
      async (ctx) => {
        await signup(ctx, email("ip1"));
        await signup(ctx, email("ip2"));
        const address = email("ip3");
        const result = await signup(ctx, address);
        expect(result.outcome).toBe("limited");
        expect(result.retryAfterSeconds).toBeGreaterThan(0);
        expect(await row(ctx.tx, address)).toBeNull();
      },
      { signupPerIpPerHour: 2 },
    );
  });

  it("limita pe adresă: peste prag, răspuns identic cu un succes, dar nu mai pleacă emailuri", async () => {
    await run(
      async (ctx) => {
        const address = email("lim");
        for (let i = 0; i < 4; i += 1) {
          expect(await signup(ctx, address)).toEqual({ outcome: "accepted" });
          ctx.clock.at = new Date(ctx.clock.at.getTime() + hours(2));
        }
        expect(await confirmMails(ctx.tx, address)).toHaveLength(2);
      },
      { signupPerEmailPerDay: 2, signupPerIpPerHour: 100, confirmationResendHours: 1 },
    );
  });

  it("adresă greșită: eroare de validare (forma adresei nu depinde de existența ei)", async () => {
    await run(async (ctx) => {
      await expect(signup(ctx, "nu-e-email")).rejects.toBeInstanceOf(ValidationError);
      await expect(signup(ctx, "")).rejects.toBeInstanceOf(ValidationError);
    });
  });
});

describe("NewsletterService.subscribe: timpii de răspuns", () => {
  it("fiecare ramură (nouă, în așteptare, confirmată, dezabonată, peste limită) durează cel puțin durata minimă", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const ctx = makeCtx(tx, { signupPerEmailPerDay: 1, signupPerIpPerHour: 100 });
      const minMs = 120;
      const timed = new NewsletterService({
        db: tx,
        counter: ctx.counter,
        appKey: APP_KEY,
        now: () => ctx.clock.at,
        readSettings: async () => ctx.settings,
        minResponseMs: minMs,
      });
      const base = { consentText: "t", consentAt: NOW, source: "footer" };
      const confirmed = email("t-conf");
      const gone = email("t-gone");
      const pending = email("t-pend");
      await tx.newsletterSubscriber.create({
        data: { ...base, email: confirmed, status: "confirmed", confirmedAt: NOW },
      });
      await tx.newsletterSubscriber.create({
        data: { ...base, email: gone, status: "unsubscribed", unsubscribedAt: NOW },
      });
      await tx.newsletterSubscriber.create({
        data: { ...base, email: pending, status: "pending" },
      });
      const over = email("t-over");
      await timed.subscribe({ email: over, source: "footer" }, FROM); // prima trece
      const durations: number[] = [];
      for (const address of [email("t-new"), pending, confirmed, gone, over]) {
        const started = Date.now();
        await timed.subscribe({ email: address, source: "footer" }, FROM);
        durations.push(Date.now() - started);
      }
      for (const ms of durations) expect(ms).toBeGreaterThanOrEqual(minMs - 5);
    });
  });
});

describe("NewsletterService.confirm: dublu opt-in", () => {
  const confirmLink = (ctx: Ctx, subscriber: { id: string; consentAt: Date }, days = 7) =>
    issueConfirmToken(
      APP_KEY,
      { subscriberId: subscriber.id, consentAt: subscriber.consentAt },
      new Date(ctx.clock.at.getTime() + days * 86_400_000),
    );

  async function pendingSubscriber(ctx: Ctx, extra: Record<string, unknown> = {}) {
    const address = email("conf");
    await signup(ctx, address);
    const saved = (await row(ctx.tx, address))!;
    if (Object.keys(extra).length > 0) {
      return ctx.tx.newsletterSubscriber.update({ where: { id: saved.id }, data: extra });
    }
    return saved;
  }

  it("din «în așteptare» devine «confirmat»; confirmedAt = acum; prima confirmare e semnalată", async () => {
    await run(async (ctx) => {
      const subscriber = await pendingSubscriber(ctx);
      ctx.clock.at = new Date(NOW.getTime() + hours(1));
      const result = await ctx.service.confirmSubscription(confirmLink(ctx, subscriber));
      expect(result).toEqual({ outcome: "confirmed", firstConfirmation: true });
      const after = await ctx.tx.newsletterSubscriber.findUnique({ where: { id: subscriber.id } });
      expect(after?.status).toBe("confirmed");
      expect(after?.confirmedAt?.getTime()).toBe(ctx.clock.at.getTime());
    });
  });

  it("a doua apăsare: «deja confirmat», fără nicio schimbare", async () => {
    await run(async (ctx) => {
      const subscriber = await pendingSubscriber(ctx);
      const token = confirmLink(ctx, subscriber);
      await ctx.service.confirmSubscription(token);
      const first = await ctx.tx.newsletterSubscriber.findUnique({ where: { id: subscriber.id } });
      ctx.clock.at = new Date(NOW.getTime() + hours(2));
      expect(await ctx.service.confirmSubscription(token)).toEqual({
        outcome: "already",
        firstConfirmation: false,
      });
      const second = await ctx.tx.newsletterSubscriber.findUnique({ where: { id: subscriber.id } });
      expect(second?.confirmedAt?.getTime()).toBe(first?.confirmedAt?.getTime());
    });
  });

  it("jeton expirat: refuzat, abonatul rămâne în așteptare", async () => {
    await run(async (ctx) => {
      const subscriber = await pendingSubscriber(ctx);
      const token = confirmLink(ctx, subscriber, 7);
      ctx.clock.at = new Date(NOW.getTime() + 8 * 86_400_000);
      expect(await ctx.service.confirmSubscription(token)).toEqual({ outcome: "expired" });
      const after = await ctx.tx.newsletterSubscriber.findUnique({ where: { id: subscriber.id } });
      expect(after?.status).toBe("pending");
    });
  });

  it("jeton alterat, gol sau de alt scop (dezabonare): refuzat; nimeni nu devine confirmat fără jeton valid", async () => {
    await run(async (ctx) => {
      const subscriber = await pendingSubscriber(ctx);
      const token = confirmLink(ctx, subscriber);
      for (const bad of [
        undefined,
        "",
        `${token}x`,
        token.slice(0, -2),
        issueNewsletterUnsubscribeToken(APP_KEY, subscriber.id),
      ]) {
        expect(await ctx.service.confirmSubscription(bad), String(bad)).toEqual({
          outcome: "invalid",
        });
      }
      const after = await ctx.tx.newsletterSubscriber.findUnique({ where: { id: subscriber.id } });
      expect(after?.status).toBe("pending");
    });
  });

  it("după dezabonare, linkul vechi nu mai confirmă nimic", async () => {
    await run(async (ctx) => {
      const subscriber = await pendingSubscriber(ctx);
      const token = confirmLink(ctx, subscriber);
      await ctx.service.unsubscribe(issueNewsletterUnsubscribeToken(APP_KEY, subscriber.id));
      expect(await ctx.service.confirmSubscription(token)).toEqual({ outcome: "invalid" });
      const after = await ctx.tx.newsletterSubscriber.findUnique({ where: { id: subscriber.id } });
      expect(after?.status).toBe("unsubscribed");
    });
  });

  it("după dezabonare și reînscriere, linkul din prima abonare nu mai e valabil, iar cel nou da", async () => {
    await run(async (ctx) => {
      const address = email("reab");
      await signup(ctx, address);
      const first = (await row(ctx.tx, address))!;
      const oldToken = confirmLink(ctx, first);
      await ctx.service.unsubscribe(issueNewsletterUnsubscribeToken(APP_KEY, first.id));
      ctx.clock.at = new Date(NOW.getTime() + hours(2));
      await signup(ctx, address);
      const second = (await row(ctx.tx, address))!;
      expect(second.status).toBe("pending");
      expect(await ctx.service.confirmSubscription(oldToken)).toEqual({ outcome: "invalid" });
      expect(await ctx.service.confirmSubscription(confirmLink(ctx, second))).toMatchObject({
        outcome: "confirmed",
      });
    });
  });

  it("flag oprit: linkul nu confirmă nimic", async () => {
    await run(
      async (ctx) => {
        const created = await ctx.tx.newsletterSubscriber.create({
          data: {
            email: email("off"),
            status: "pending",
            source: "footer",
            consentText: "t",
            consentAt: NOW,
          },
        });
        expect(await ctx.service.confirmSubscription(confirmLink(ctx, created))).toEqual({
          outcome: "unavailable",
        });
        const after = await ctx.tx.newsletterSubscriber.findUnique({ where: { id: created.id } });
        expect(after?.status).toBe("pending");
      },
      { featureOn: false },
    );
  });

  it("abonat legat de un cont: confirmarea pune și decizia din cont (aceeași tranzacție)", async () => {
    await run(async (ctx) => {
      const customer = await createCustomer(ctx.tx, { emailVerified: false });
      const created = await ctx.tx.newsletterSubscriber.create({
        data: {
          email: customer.email,
          userId: customer.id,
          status: "pending",
          source: "account",
          consentText: MARKETING_CONSENT_TEXT,
          consentAt: NOW,
        },
      });
      await ctx.tx.customerPreference.create({
        data: {
          userId: customer.id,
          marketingOptIn: true,
          marketingDecisionAt: NOW,
          marketingDecisionText: "text vechi",
        },
      });
      await ctx.service.confirmSubscription(confirmLink(ctx, created));
      const preference = await ctx.tx.customerPreference.findUnique({
        where: { userId: customer.id },
      });
      expect(preference).toMatchObject({
        marketingOptIn: true,
        marketingDecisionText: MARKETING_CONSENT_TEXT,
      });
    });
  });
});

describe("NewsletterService.unsubscribe: dezabonarea cu un click", () => {
  const link = (id: string) => issueNewsletterUnsubscribeToken(APP_KEY, id);

  async function confirmedSubscriber(ctx: Ctx, extra: Record<string, unknown> = {}) {
    return ctx.tx.newsletterSubscriber.create({
      data: {
        email: email("unsub"),
        status: "confirmed",
        source: "footer",
        consentText: "t",
        consentAt: new Date(NOW.getTime() - hours(10)),
        confirmedAt: new Date(NOW.getTime() - hours(9)),
        ...extra,
      },
    });
  }

  it("confirmat → dezabonat, cu momentul; a doua apăsare nu schimbă nimic", async () => {
    await run(async (ctx) => {
      const subscriber = await confirmedSubscriber(ctx);
      expect(await ctx.service.unsubscribe(link(subscriber.id))).toBe("done");
      const first = await ctx.tx.newsletterSubscriber.findUnique({ where: { id: subscriber.id } });
      expect(first).toMatchObject({ status: "unsubscribed" });
      expect(first?.unsubscribedAt?.getTime()).toBe(ctx.clock.at.getTime());
      ctx.clock.at = new Date(NOW.getTime() + hours(3));
      expect(await ctx.service.unsubscribe(link(subscriber.id))).toBe("done");
      const second = await ctx.tx.newsletterSubscriber.findUnique({ where: { id: subscriber.id } });
      expect(second?.unsubscribedAt?.getTime()).toBe(first?.unsubscribedAt?.getTime());
    });
  });

  it("funcționează și cu flag-ul oprit și cu orice setări (dezabonarea merge ÎNTOTDEAUNA)", async () => {
    await run(
      async (ctx) => {
        const subscriber = await confirmedSubscriber(ctx);
        expect(await ctx.service.unsubscribe(link(subscriber.id))).toBe("done");
        const after = await ctx.tx.newsletterSubscriber.findUnique({
          where: { id: subscriber.id },
        });
        expect(after?.status).toBe("unsubscribed");
      },
      { featureOn: false, welcomeEnabled: false },
    );
  });

  it("nu expiră: același link funcționează și peste ani", async () => {
    await run(async (ctx) => {
      const subscriber = await confirmedSubscriber(ctx);
      const token = link(subscriber.id);
      ctx.clock.at = new Date(NOW.getTime() + 10 * 365 * 86_400_000);
      expect(await ctx.service.unsubscribe(token)).toBe("done");
    });
  });

  it("din «în așteptare» devine «dezabonat»", async () => {
    await run(async (ctx) => {
      const address = email("pend");
      await signup(ctx, address);
      const pending = (await row(ctx.tx, address))!;
      expect(await ctx.service.unsubscribe(link(pending.id))).toBe("done");
      expect((await row(ctx.tx, address))?.status).toBe("unsubscribed");
    });
  });

  it("jeton alterat, gol sau de alt scop (confirmare): «invalid», nimic nu se schimbă", async () => {
    await run(async (ctx) => {
      const subscriber = await confirmedSubscriber(ctx);
      const confirmToken = issueConfirmToken(
        APP_KEY,
        { subscriberId: subscriber.id, consentAt: subscriber.consentAt },
        new Date(NOW.getTime() + 86_400_000),
      );
      for (const bad of [undefined, "", `${link(subscriber.id)}x`, subscriber.id, confirmToken]) {
        expect(await ctx.service.unsubscribe(bad), String(bad)).toBe("invalid");
      }
      const after = await ctx.tx.newsletterSubscriber.findUnique({ where: { id: subscriber.id } });
      expect(after?.status).toBe("confirmed");
    });
  });

  it("jeton valid pentru un abonat șters (la cerere): «gata», fără să dezvăluie nimic", async () => {
    await run(async (ctx) => {
      const subscriber = await confirmedSubscriber(ctx);
      const token = link(subscriber.id);
      await ctx.tx.newsletterSubscriber.delete({ where: { id: subscriber.id } });
      expect(await ctx.service.unsubscribe(token)).toBe("done");
    });
  });

  it("abonat legat de un cont: retrage și decizia din cont (aceeași tranzacție)", async () => {
    await run(async (ctx) => {
      const customer = await createCustomer(ctx.tx);
      await ctx.tx.customerPreference.create({
        data: {
          userId: customer.id,
          marketingOptIn: true,
          marketingDecisionAt: NOW,
          marketingDecisionText: "text vechi",
        },
      });
      const subscriber = await confirmedSubscriber(ctx, {
        userId: customer.id,
        email: customer.email,
      });
      ctx.clock.at = new Date(NOW.getTime() + hours(1));
      await ctx.service.unsubscribe(link(subscriber.id));
      const preference = await ctx.tx.customerPreference.findUnique({
        where: { userId: customer.id },
      });
      expect(preference?.marketingOptIn).toBe(false);
      expect(preference?.marketingDecisionAt?.getTime()).toBe(ctx.clock.at.getTime());
    });
  });
});

describe("syncAccountConsent: contul și abonatul au o singură sursă de adevăr", () => {
  const settingsOn = (over: Partial<NewsletterSettings> = {}): NewsletterSettings => ({
    ...newsletterSettingsFrom(new Map(), true),
    ...over,
  });

  it("client cu email verificat care bifează: confirmat direct, fără email de confirmare; prima confirmare semnalată o singură dată", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await createCustomer(tx);
      const first = await syncAccountConsent(tx, {
        userId: customer.id,
        optIn: true,
        now: NOW,
        settings: settingsOn(),
      });
      expect(first).toMatchObject({ status: "confirmed", firstConfirmation: true });
      const saved = await tx.newsletterSubscriber.findUnique({ where: { userId: customer.id } });
      expect(saved).toMatchObject({
        email: customer.email,
        status: "confirmed",
        source: "account",
        consentText: MARKETING_CONSENT_TEXT,
      });
      expect(await confirmMails(tx, customer.email)).toHaveLength(0);
      const again = await syncAccountConsent(tx, {
        userId: customer.id,
        optIn: true,
        now: new Date(NOW.getTime() + 1000),
        settings: settingsOn(),
      });
      expect(again).toMatchObject({ status: "confirmed", firstConfirmation: false });
    });
  });

  it("client cu email neverificat: în așteptare și email de confirmare (cu flag pornit); fără email cu flag oprit", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const on = await createCustomer(tx, { emailVerified: false });
      const result = await syncAccountConsent(tx, {
        userId: on.id,
        optIn: true,
        now: NOW,
        settings: settingsOn(),
      });
      expect(result).toMatchObject({ status: "pending", firstConfirmation: false });
      expect(await confirmMails(tx, on.email)).toHaveLength(1);

      const off = await createCustomer(tx, { emailVerified: false });
      await syncAccountConsent(tx, {
        userId: off.id,
        optIn: true,
        now: NOW,
        settings: settingsOn({ featureOn: false }),
      });
      expect(
        (await tx.newsletterSubscriber.findUnique({ where: { userId: off.id } }))?.status,
      ).toBe("pending");
      expect(await confirmMails(tx, off.email)).toHaveLength(0);
    });
  });

  it("retragerea acordului dezabonează; fără rând și fără acord, nu se creează nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await createCustomer(tx);
      const none = await syncAccountConsent(tx, {
        userId: customer.id,
        optIn: false,
        now: NOW,
        settings: settingsOn(),
      });
      expect(none.status).toBeNull();
      expect(await tx.newsletterSubscriber.count({ where: { userId: customer.id } })).toBe(0);
      await syncAccountConsent(tx, {
        userId: customer.id,
        optIn: true,
        now: NOW,
        settings: settingsOn(),
      });
      const later = new Date(NOW.getTime() + hours(1));
      const result = await syncAccountConsent(tx, {
        userId: customer.id,
        optIn: false,
        now: later,
        settings: settingsOn(),
      });
      expect(result.status).toBe("unsubscribed");
      const saved = await tx.newsletterSubscriber.findUnique({ where: { userId: customer.id } });
      expect(saved?.unsubscribedAt?.getTime()).toBe(later.getTime());
    });
  });

  it("rândul unui oaspete cu același email se leagă de cont (un singur rând pe adresă)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await createCustomer(tx);
      await tx.newsletterSubscriber.create({
        data: {
          email: customer.email,
          status: "confirmed",
          source: "footer",
          consentText: "t",
          consentAt: new Date(NOW.getTime() - hours(5)),
          confirmedAt: new Date(NOW.getTime() - hours(4)),
        },
      });
      await syncAccountConsent(tx, {
        userId: customer.id,
        optIn: true,
        now: NOW,
        settings: settingsOn(),
      });
      const rows = await tx.newsletterSubscriber.findMany({ where: { email: customer.email } });
      expect(rows).toHaveLength(1);
      expect(rows[0]?.userId).toBe(customer.id);
      expect(rows[0]?.status).toBe("confirmed");
    });
  });

  it("cont anonimizat: nimic nu se scrie", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await createCustomer(tx);
      await tx.user.update({ where: { id: customer.id }, data: { anonymizedAt: NOW } });
      const result = await syncAccountConsent(tx, {
        userId: customer.id,
        optIn: true,
        now: NOW,
        settings: settingsOn(),
      });
      expect(result.status).toBeNull();
      expect(await tx.newsletterSubscriber.count({ where: { userId: customer.id } })).toBe(0);
    });
  });
});

describe("setMarketingConsent (contul) și abonatul nu pot diverge", () => {
  /** Invariant pentru un client cu email verificat: bifa = abonat confirmat; nebifat = dezabonat sau fără rând. */
  async function expectAligned(tx: TestTx, userId: string) {
    const preference = await tx.customerPreference.findUnique({ where: { userId } });
    const subscriber = await tx.newsletterSubscriber.findUnique({ where: { userId } });
    if (preference?.marketingOptIn === true) {
      expect(subscriber?.status).toBe("confirmed");
    } else {
      expect(subscriber === null || subscriber.status === "unsubscribed").toBe(true);
    }
  }

  it("orice succesiune de bifări, linkuri de dezabonare și confirmări păstrează cele două în acord", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const ctx = makeCtx(tx);
      const customer = await createCustomer(tx);
      const steps: ("on" | "off" | "link" | "confirm")[] = [
        "on",
        "off",
        "on",
        "link",
        "on",
        "on",
        "off",
        "off",
        "link",
        "on",
        "confirm",
        "link",
      ];
      let at = NOW.getTime();
      for (const step of steps) {
        at += 60_000;
        ctx.clock.at = new Date(at);
        const subscriber = await tx.newsletterSubscriber.findUnique({
          where: { userId: customer.id },
        });
        if (step === "on" || step === "off") {
          await setMarketingConsent(tx, customer.id, step === "on", ctx.clock.at);
        } else if (step === "link" && subscriber) {
          await ctx.service.unsubscribe(issueNewsletterUnsubscribeToken(APP_KEY, subscriber.id));
        } else if (step === "confirm" && subscriber) {
          await ctx.service.confirmSubscription(
            issueConfirmToken(
              APP_KEY,
              { subscriberId: subscriber.id, consentAt: subscriber.consentAt },
              new Date(at + 86_400_000),
            ),
          );
        }
        await expectAligned(tx, customer.id);
      }
    });
  });

  it("setMarketingConsent salvează decizia, momentul și textul exact, și creează abonatul", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await createCustomer(tx);
      await setMarketingConsent(tx, customer.id, true, NOW);
      const preference = await tx.customerPreference.findUnique({ where: { userId: customer.id } });
      expect(preference).toMatchObject({
        marketingOptIn: true,
        marketingDecisionText: MARKETING_CONSENT_TEXT,
      });
      expect(preference?.marketingDecisionAt?.getTime()).toBe(NOW.getTime());
      expect(
        (await tx.newsletterSubscriber.findUnique({ where: { userId: customer.id } }))?.status,
      ).toBe("confirmed");
    });
  });
});
