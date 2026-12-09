import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { MemoryCounterStore } from "../auth/counter-store";
import { newsletterSettingsFrom } from "./newsletter-settings";
import { NewsletterService } from "./newsletter-service";
import { issueConfirmToken, issueNewsletterUnsubscribeToken } from "./newsletter-tokens";

/**
 * Faza 17c, cereri SIMULTANE pe Postgres real (tranzacții comise, conexiuni separate): o adresă ajunge un singur rând și primește
 * un singur email de confirmare; o confirmare dublă face o singură «prima confirmare». Rândurile create aici se șterg la final
 * (abonații și emailurile lor din outbox); nu se scrie nimic în audit.
 */
const db = getDb();
const APP_KEY = Buffer.alloc(32, 9).toString("base64");
const created: string[] = [];

afterAll(async () => {
  if (created.length > 0) {
    const subscribers = await db.newsletterSubscriber.findMany({
      where: { email: { in: created } },
      select: { id: true },
    });
    const links = await db.newsletterWelcomeCoupon.findMany({
      where: { subscriberId: { in: subscribers.map((s) => s.id) } },
      select: { discountId: true },
    });
    await db.emailDispatch.deleteMany({ where: { recipient: { in: created } } });
    await db.newsletterSubscriber.deleteMany({ where: { email: { in: created } } });
    // legătura se șterge odată cu abonatul; cuponul de bun venit creat în test se șterge separat
    await db.discount.deleteMany({ where: { id: { in: links.map((l) => l.discountId) } } });
  }
  await db.$disconnect();
});

const address = (tag: string) => {
  const value = `conc-${tag}-${Math.random().toString(36).slice(2, 10)}@exemplu.test`;
  created.push(value);
  return value;
};

function service(over: Parameters<typeof newsletterSettingsFrom>[0] = new Map()) {
  const settings = {
    ...newsletterSettingsFrom(over, true),
    signupPerEmailPerDay: 100,
    signupPerIpPerHour: 1_000,
  };
  const svc = new NewsletterService({
    db,
    counter: new MemoryCounterStore(),
    appKey: APP_KEY,
    now: () => new Date(),
    readSettings: async () => settings,
    pad: async () => undefined,
  });
  return { svc };
}

describe("newsletter sub cereri simultane", () => {
  it("8 înscrieri deodată pe aceeași adresă nouă: un singur rând și un singur email de confirmare", async () => {
    const email = address("signup");
    const { svc } = service();
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        svc.subscribe({ email, source: "footer" }, { ip: "203.0.113.9" }),
      ),
    );
    expect(results.every((result) => result.outcome === "accepted")).toBe(true);
    expect(await db.newsletterSubscriber.count({ where: { email } })).toBe(1);
    expect(
      await db.emailDispatch.count({
        where: { template: "marketing.newsletter_confirm", recipient: email },
      }),
    ).toBe(1);
  });

  it("6 confirmări deodată cu același jeton: o singură «prima confirmare», o singură rulare a cuponului", async () => {
    const email = address("confirm");
    const { svc } = service();
    await svc.subscribe({ email, source: "footer" }, { ip: null });
    const row = await db.newsletterSubscriber.findUniqueOrThrow({ where: { email } });
    const token = issueConfirmToken(
      APP_KEY,
      { subscriberId: row.id, consentAt: row.consentAt },
      new Date(Date.now() + 86_400_000),
    );
    const results = await Promise.all(
      Array.from({ length: 6 }, () => svc.confirmSubscription(token)),
    );
    const firsts = results.filter(
      (result) => result.outcome === "confirmed" && result.firstConfirmation,
    );
    expect(firsts).toHaveLength(1);
    expect(
      results.every((result) => result.outcome === "confirmed" || result.outcome === "already"),
    ).toBe(true);
    expect(await db.newsletterWelcomeCoupon.count({ where: { subscriberId: row.id } })).toBe(1);
    expect((await db.newsletterSubscriber.findUniqueOrThrow({ where: { email } })).status).toBe(
      "confirmed",
    );
  });

  it("dezabonări și confirmări amestecate pe același abonat: starea finală e validă și consecventă", async () => {
    const email = address("mix");
    const { svc } = service();
    await svc.subscribe({ email, source: "footer" }, { ip: null });
    const row = await db.newsletterSubscriber.findUniqueOrThrow({ where: { email } });
    const confirm = issueConfirmToken(
      APP_KEY,
      { subscriberId: row.id, consentAt: row.consentAt },
      new Date(Date.now() + 86_400_000),
    );
    const unsubscribe = issueNewsletterUnsubscribeToken(APP_KEY, row.id);
    await Promise.all([
      ...Array.from({ length: 4 }, () => svc.confirmSubscription(confirm)),
      ...Array.from({ length: 4 }, () => svc.unsubscribe(unsubscribe)),
    ]);
    const after = await db.newsletterSubscriber.findUniqueOrThrow({ where: { email } });
    expect(["confirmed", "unsubscribed"]).toContain(after.status);
    expect(after.status === "unsubscribed").toBe(after.unsubscribedAt !== null);
    // după toate, o dezabonare rămâne în picioare
    await svc.unsubscribe(unsubscribe);
    expect((await db.newsletterSubscriber.findUniqueOrThrow({ where: { email } })).status).toBe(
      "unsubscribed",
    );
  });
});

describe("cuponul de bun venit sub cereri simultane", () => {
  it("6 confirmări deodată: exact un cupon de bun venit și exact un email de bun venit", async () => {
    const email = address("welcome");
    const { svc } = service();
    await svc.subscribe({ email, source: "footer" }, { ip: null });
    const row = await db.newsletterSubscriber.findUniqueOrThrow({ where: { email } });
    const token = issueConfirmToken(
      APP_KEY,
      { subscriberId: row.id, consentAt: row.consentAt },
      new Date(Date.now() + 86_400_000),
    );
    await Promise.all(Array.from({ length: 6 }, () => svc.confirmSubscription(token)));
    const links = await db.newsletterWelcomeCoupon.findMany({ where: { subscriberId: row.id } });
    expect(links).toHaveLength(1);
    expect(
      await db.emailDispatch.count({
        where: { template: "marketing.newsletter_welcome", recipient: email },
      }),
    ).toBe(1);
  });
});
