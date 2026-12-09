import { afterAll, describe, expect, it } from "vitest";
import { getDb, type Prisma } from "@ecom/db";
import { createCustomer, uid } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/**
 * Faza 17c, schema marketingului prin email, pe Postgres real. Fiecare constrângere are un test care o încalcă, iar CHECK-urile
 * compuse au și cazul «una setată, una nulă» (un CHECK cu rezultat NULL TRECE). O instrucțiune refuzată anulează tranzacția
 * Postgres, de aceea fiecare refuz e ULTIMA operație a tranzacției lui. Fără date de seed: totul se creează aici (tranzacție
 * anulată). Datele sunt relative la `Date.now()`.
 */
const db = getDb();

afterAll(async () => {
  await db.$disconnect();
});

const rejects = (fn: (tx: TestTx) => Promise<unknown>, pattern: RegExp): Promise<void> =>
  expect(
    inRolledBackTransaction(db, async (tx) => {
      await fn(tx);
      await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
    }),
  ).rejects.toThrow(pattern);

const accepts = (fn: (tx: TestTx) => Promise<unknown>) =>
  inRolledBackTransaction(db, async (tx) => {
    await fn(tx);
    await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  });

const now = () => new Date();
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);

type SubscriberData = Prisma.NewsletterSubscriberUncheckedCreateInput;

/** Un abonat valid, în așteptare; `over` îl strică într-un singur loc. */
const subscriber = (over: Record<string, unknown> = {}): SubscriberData =>
  ({
    email: `abonat-${uid()}@exemplu.test`,
    status: "pending",
    source: "footer",
    consentText: "Vreau să primesc oferte pe email.",
    consentAt: now(),
    ...over,
  }) as SubscriberData;

const confirmed = (over: Record<string, unknown> = {}) =>
  subscriber({ status: "confirmed", confirmedAt: now(), ...over });
const unsubscribed = (over: Record<string, unknown> = {}) =>
  subscriber({ status: "unsubscribed", unsubscribedAt: now(), ...over });

describe("newsletter_subscriber: forme valide", () => {
  it.each([
    ["în așteptare", subscriber()],
    ["confirmat", confirmed()],
    ["dezabonat după confirmare", unsubscribed({ confirmedAt: hoursAgo(5) })],
    [
      "dezabonat fără să fi confirmat vreodată (dezabonat de admin din «În așteptare»)",
      unsubscribed(),
    ],
    [
      "în așteptare după o reabonare (a fost confirmat cândva)",
      subscriber({ confirmedAt: hoursAgo(48) }),
    ],
    ["sursa checkout", subscriber({ source: "checkout" })],
    ["sursa account", subscriber({ source: "account" })],
    ["cu emailul de confirmare trimis", subscriber({ lastConfirmationSentAt: now() })],
  ])("%s", async (_name, data) => {
    await accepts(async (tx) => {
      await tx.newsletterSubscriber.create({ data });
    });
  });

  it("cu cont de client, o singură dată pe client", async () => {
    await accepts(async (tx) => {
      const customer = await createCustomer(tx);
      await tx.newsletterSubscriber.create({ data: confirmed({ userId: customer.id }) });
    });
  });
});

describe("newsletter_subscriber: constrângeri", () => {
  it("starea necunoscută e refuzată", async () => {
    await rejects(async (tx) => {
      await tx.newsletterSubscriber.create({ data: subscriber({ status: "active" }) });
    }, /newsletter_subscriber_status_check/);
  });

  it("sursa necunoscută e refuzată", async () => {
    await rejects(async (tx) => {
      await tx.newsletterSubscriber.create({ data: subscriber({ source: "popup" }) });
    }, /newsletter_subscriber_source_check/);
  });

  it.each([
    ["fără @", "abonat.exemplu.test"],
    ["cu majuscule (emailul se păstrează normalizat)", "Abonat@Exemplu.test"],
    ["cu spații la capete", " abonat@exemplu.test "],
    ["gol", ""],
  ])("emailul %s e refuzat", async (_name, email) => {
    await rejects(async (tx) => {
      await tx.newsletterSubscriber.create({ data: subscriber({ email }) });
    }, /newsletter_subscriber_email_check/);
  });

  it("emailul e unic", async () => {
    const email = `dublu-${uid()}@exemplu.test`;
    await rejects(async (tx) => {
      await tx.newsletterSubscriber.create({ data: subscriber({ email }) });
      await tx.newsletterSubscriber.create({ data: subscriber({ email }) });
    }, /Unique constraint|newsletter_subscriber_email_key/);
  });

  it("un client are cel mult un rând de abonat", async () => {
    await rejects(async (tx) => {
      const customer = await createCustomer(tx);
      await tx.newsletterSubscriber.create({ data: subscriber({ userId: customer.id }) });
      await tx.newsletterSubscriber.create({ data: subscriber({ userId: customer.id }) });
    }, /Unique constraint|newsletter_subscriber_userId_key/);
  });

  it("textul acordului gol sau peste 1000 de caractere e refuzat", async () => {
    await rejects(async (tx) => {
      await tx.newsletterSubscriber.create({ data: subscriber({ consentText: "   " }) });
    }, /newsletter_subscriber_consent_check/);
    await rejects(async (tx) => {
      await tx.newsletterSubscriber.create({
        data: subscriber({ consentText: "a".repeat(1_001) }),
      });
    }, /newsletter_subscriber_consent_check/);
  });

  describe("confirmedAt și starea", () => {
    it("confirmat fără confirmedAt e refuzat (una setată, una nulă)", async () => {
      await rejects(async (tx) => {
        await tx.newsletterSubscriber.create({ data: subscriber({ status: "confirmed" }) });
      }, /newsletter_subscriber_status_state_check/);
    });

    it("confirmat cu unsubscribedAt setat e refuzat", async () => {
      await rejects(async (tx) => {
        await tx.newsletterSubscriber.create({ data: confirmed({ unsubscribedAt: now() }) });
      }, /newsletter_subscriber_status_state_check/);
    });
  });

  describe("unsubscribedAt și starea", () => {
    it("dezabonat fără unsubscribedAt e refuzat (una setată, una nulă)", async () => {
      await rejects(async (tx) => {
        await tx.newsletterSubscriber.create({ data: subscriber({ status: "unsubscribed" }) });
      }, /newsletter_subscriber_status_state_check/);
    });

    it("în așteptare cu unsubscribedAt setat e refuzat", async () => {
      await rejects(async (tx) => {
        await tx.newsletterSubscriber.create({ data: subscriber({ unsubscribedAt: now() }) });
      }, /newsletter_subscriber_status_state_check/);
    });
  });

  it("ștergerea clientului șterge rândul de abonat, iar ștergerea abonatului nu atinge clientul", async () => {
    await accepts(async (tx) => {
      const customer = await createCustomer(tx);
      const row = await tx.newsletterSubscriber.create({
        data: confirmed({ userId: customer.id }),
      });
      await tx.newsletterSubscriber.delete({ where: { id: row.id } });
      expect(await tx.user.findUnique({ where: { id: customer.id } })).not.toBeNull();
      const again = await tx.newsletterSubscriber.create({
        data: confirmed({ userId: customer.id }),
      });
      await tx.user.delete({ where: { id: customer.id } });
      expect(await tx.newsletterSubscriber.findUnique({ where: { id: again.id } })).toBeNull();
    });
  });
});

// ------------------------------------------------------------------------------------------ cuponul de bun venit

const discount = (tx: TestTx) =>
  tx.discount.create({
    data: {
      code: `T${uid().toUpperCase()}`,
      name: "Bun venit (probă)",
      type: "percent",
      percentBps: 1_000,
      usageLimit: 1,
      firstOrderOnly: true,
    },
  });

describe("newsletter_welcome_coupon", () => {
  it("leagă un abonat de un cupon", async () => {
    await accepts(async (tx) => {
      const row = await tx.newsletterSubscriber.create({ data: confirmed() });
      const coupon = await discount(tx);
      await tx.newsletterWelcomeCoupon.create({
        data: { subscriberId: row.id, discountId: coupon.id },
      });
    });
  });

  it("un abonat are cel mult un cupon de bun venit", async () => {
    await rejects(async (tx) => {
      const row = await tx.newsletterSubscriber.create({ data: confirmed() });
      const first = await discount(tx);
      const second = await discount(tx);
      await tx.newsletterWelcomeCoupon.create({
        data: { subscriberId: row.id, discountId: first.id },
      });
      await tx.newsletterWelcomeCoupon.create({
        data: { subscriberId: row.id, discountId: second.id },
      });
    }, /Unique constraint|newsletter_welcome_coupon_subscriberId_key/);
  });

  it("un cupon aparține cel mult unui abonat", async () => {
    await rejects(async (tx) => {
      const a = await tx.newsletterSubscriber.create({ data: confirmed() });
      const b = await tx.newsletterSubscriber.create({ data: confirmed() });
      const coupon = await discount(tx);
      await tx.newsletterWelcomeCoupon.create({
        data: { subscriberId: a.id, discountId: coupon.id },
      });
      await tx.newsletterWelcomeCoupon.create({
        data: { subscriberId: b.id, discountId: coupon.id },
      });
    }, /Unique constraint|newsletter_welcome_coupon_discountId_key/);
  });

  it("ștergerea abonatului șterge legătura, dar nu cuponul", async () => {
    await accepts(async (tx) => {
      const row = await tx.newsletterSubscriber.create({ data: confirmed() });
      const coupon = await discount(tx);
      await tx.newsletterWelcomeCoupon.create({
        data: { subscriberId: row.id, discountId: coupon.id },
      });
      await tx.newsletterSubscriber.delete({ where: { id: row.id } });
      expect(await tx.newsletterWelcomeCoupon.count({ where: { discountId: coupon.id } })).toBe(0);
      expect(await tx.discount.findUnique({ where: { id: coupon.id } })).not.toBeNull();
    });
  });

  it("un cupon legat de un abonat nu se poate șterge direct (RESTRICT)", async () => {
    await rejects(async (tx) => {
      const row = await tx.newsletterSubscriber.create({ data: confirmed() });
      const coupon = await discount(tx);
      await tx.newsletterWelcomeCoupon.create({
        data: { subscriberId: row.id, discountId: coupon.id },
      });
      await tx.discount.delete({ where: { id: coupon.id } });
    }, /foreign key|newsletter_welcome_coupon_discountId_fkey/i);
  });
});

// ------------------------------------------------------------------------------------------ mementourile de coș

type ReminderData = Prisma.AbandonedCartReminderUncheckedCreateInput;

const reminder = async (tx: TestTx, over: Record<string, unknown> = {}): Promise<ReminderData> => {
  const customer = await createCustomer(tx);
  return {
    cartId: `cart_${uid()}`,
    userId: customer.id,
    step: 1,
    episodeAt: hoursAgo(2),
    ...over,
  } as ReminderData;
};

const sent = { status: "sent", sentAt: now() };
const skipped = { status: "skipped", skipReason: "consent_withdrawn" };

describe("abandoned_cart_reminder: forme valide", () => {
  it.each([
    ["în coadă", {}],
    ["trimis", sent],
    ["sărit, cu motiv", skipped],
    ["pasul 2", { step: 2 }],
    ["pasul 3", { step: 3 }],
  ])("%s", async (_name, over) => {
    await accepts(async (tx) => {
      await tx.abandonedCartReminder.create({ data: await reminder(tx, over) });
    });
  });
});

describe("abandoned_cart_reminder: constrângeri", () => {
  it.each([[0], [4], [-1]])("pasul %i e refuzat", async (step) => {
    await rejects(async (tx) => {
      await tx.abandonedCartReminder.create({ data: await reminder(tx, { step }) });
    }, /abandoned_cart_reminder_step_check/);
  });

  it("starea necunoscută e refuzată", async () => {
    await rejects(async (tx) => {
      await tx.abandonedCartReminder.create({ data: await reminder(tx, { status: "failed" }) });
    }, /abandoned_cart_reminder_status_check/);
  });

  it("sărit fără motiv e refuzat (una setată, una nulă)", async () => {
    await rejects(async (tx) => {
      await tx.abandonedCartReminder.create({
        data: await reminder(tx, { status: "skipped" }),
      });
    }, /abandoned_cart_reminder_skip_check/);
  });

  it("motiv de omitere pe un rând care nu e sărit e refuzat (una setată, una nulă)", async () => {
    await rejects(async (tx) => {
      await tx.abandonedCartReminder.create({
        data: await reminder(tx, { skipReason: "consent_withdrawn" }),
      });
    }, /abandoned_cart_reminder_skip_check/);
  });

  it("motivul de omitere gol e refuzat", async () => {
    await rejects(async (tx) => {
      await tx.abandonedCartReminder.create({
        data: await reminder(tx, { status: "skipped", skipReason: "  " }),
      });
    }, /abandoned_cart_reminder_skip_check/);
  });

  it("trimis fără sentAt e refuzat (una setată, una nulă)", async () => {
    await rejects(async (tx) => {
      await tx.abandonedCartReminder.create({ data: await reminder(tx, { status: "sent" }) });
    }, /abandoned_cart_reminder_sent_check/);
  });

  it("sentAt pe un rând care nu e trimis e refuzat (una setată, una nulă)", async () => {
    await rejects(async (tx) => {
      await tx.abandonedCartReminder.create({ data: await reminder(tx, { sentAt: now() }) });
    }, /abandoned_cart_reminder_sent_check/);
  });

  it("un pas pe același coș și același episod există o singură dată", async () => {
    await rejects(async (tx) => {
      const first = await reminder(tx);
      await tx.abandonedCartReminder.create({ data: first });
      await tx.abandonedCartReminder.create({
        data: { ...first, userId: first.userId },
      });
    }, /Unique constraint|abandoned_cart_reminder_cartId_step_episodeAt_key/);
  });

  it("același pas pe un alt episod sau alt pas pe același episod sunt permise", async () => {
    await accepts(async (tx) => {
      const first = await reminder(tx);
      await tx.abandonedCartReminder.create({ data: first });
      await tx.abandonedCartReminder.create({ data: { ...first, episodeAt: hoursAgo(1) } });
      await tx.abandonedCartReminder.create({ data: { ...first, step: 2 } });
    });
  });

  it("ștergerea clientului șterge mementourile lui; mementoul nu ține coșul în viață", async () => {
    await accepts(async (tx) => {
      const data = await reminder(tx);
      const row = await tx.abandonedCartReminder.create({ data });
      await tx.user.delete({ where: { id: data.userId } });
      expect(await tx.abandonedCartReminder.findUnique({ where: { id: row.id } })).toBeNull();
    });
  });

  it("coșul poate dispărea fără să fie blocat de memento (fără cheie străină spre coș)", async () => {
    await accepts(async (tx) => {
      const customer = await createCustomer(tx);
      const cart = await tx.cart.create({
        data: { userId: customer.id, expiresAt: new Date(Date.now() + 86_400_000) },
      });
      await tx.abandonedCartReminder.create({
        data: { cartId: cart.id, userId: customer.id, step: 1, episodeAt: hoursAgo(2) },
      });
      await tx.cart.delete({ where: { id: cart.id } });
      expect(await tx.abandonedCartReminder.count({ where: { cartId: cart.id } })).toBe(1);
    });
  });
});
