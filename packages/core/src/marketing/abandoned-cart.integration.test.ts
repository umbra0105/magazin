import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { setMarketingConsent } from "../account/profile";
import { createCustomer, createOrder, createProduct } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { abandonedCartSettingsFrom, type AbandonedCartSettings } from "./abandoned-cart-settings";
import {
  prepareAbandonedCartEmail,
  queueAbandonedCartReminders,
  reconcileAbandonedCartReminders,
  runAbandonedCartCycle,
} from "./abandoned-cart";
import { verifyNewsletterUnsubscribeToken } from "./newsletter-tokens";

/**
 * Coșul abandonat (Faza 17c), pe Postgres real, cu ceas injectat: fereastra de minute, episodul, pașii, acordul, comanda, coșul
 * modificat sau gol, produsele indisponibile, idempotența și reverificarea la trimitere. Fără date de seed (depozitul implicit se
 * creează aici), fără date fixe față de «acum».
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const APP_KEY = Buffer.alloc(32, 6).toString("base64");
const APP_URL = "https://magazin.exemplu/";
const NOW = new Date(Date.now());
const minutes = (count: number) => count * 60_000;
const at = (offsetMinutes: number) => new Date(NOW.getTime() + minutes(offsetMinutes));

const settingsOf = (over: Partial<AbandonedCartSettings> = {}): AbandonedCartSettings => ({
  ...abandonedCartSettingsFrom(new Map(), true),
  ...over,
});

async function warehouse(tx: TestTx) {
  const existing = await tx.warehouse.findFirst({ where: { isDefault: true } });
  return (
    existing ??
    tx.warehouse.create({
      data: {
        code: `w_${Math.random().toString(36).slice(2, 8)}`,
        name: "Depozit probă",
        isDefault: true,
      },
    })
  );
}

/** Un produs vandabil: negestionat, «în stoc» (disponibilitatea vine din regula comună). */
async function product(tx: TestTx, over: { title?: string; status?: string } = {}) {
  const created = await createProduct(tx, over.status ? { status: over.status } : {});
  await tx.product.update({
    where: { id: created.id },
    data: { manageStock: false, stockStatus: "instock", ...(over.title && { title: over.title }) },
  });
  return created;
}

/** Un client cu acord valid de marketing (prin calea obișnuită: preferința din cont, cu email verificat). */
async function consenting(tx: TestTx, over: { emailVerified?: boolean } = {}) {
  const customer = await createCustomer(tx, over);
  await setMarketingConsent(tx, customer.id, true, new Date(NOW.getTime() - 86_400_000 * 20));
  return customer;
}

async function cartOf(
  tx: TestTx,
  userId: string | null,
  variantIds: string[],
  idleMinutes: number,
) {
  const cart = await tx.cart.create({
    data: {
      ...(userId ? { userId } : { tokenHash: `h_${Math.random().toString(36).slice(2, 12)}` }),
      expiresAt: at(60 * 24 * 30),
      items: { create: variantIds.map((variantId) => ({ variantId, quantity: 10_000n })) },
    },
  });
  // «nemodificat de» N minute: updatedAt se pune explicit (Prisma îl pune pe «acum» la creare)
  await tx.$executeRaw`UPDATE cart SET "updatedAt" = ${new Date(NOW.getTime() - minutes(idleMinutes))} WHERE id = ${cart.id}`;
  return cart.id;
}

const enableFlag = (tx: TestTx) =>
  tx.featureFlag.upsert({
    where: { key: "abandonedCart" },
    create: { key: "abandonedCart", enabled: true },
    update: { enabled: true },
  });

const reminders = (tx: TestTx, cartId: string) =>
  tx.abandonedCartReminder.findMany({ where: { cartId }, orderBy: [{ step: "asc" }] });
const mails = (tx: TestTx, email: string) =>
  tx.emailDispatch.findMany({
    where: { template: { startsWith: "marketing.abandoned_cart_" }, recipient: email },
    orderBy: { createdAt: "asc" },
  });

async function ready(tx: TestTx, idleMinutes: number) {
  await warehouse(tx);
  const customer = await consenting(tx);
  const item = await product(tx, { title: "Pompă de căldură X" });
  const cartId = await cartOf(tx, customer.id, [item.variantId], idleMinutes);
  return { customer, item, cartId };
}

describe("fereastra de minute și pașii", () => {
  it("sub primul prag nu pleacă nimic; la prag pleacă pasul 1, o singură dată, prin outbox", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, cartId } = await ready(tx, 59);
      const settings = settingsOf();
      expect(await queueAbandonedCartReminders(tx, { now: NOW, settings })).toMatchObject({
        queued: 0,
      });
      expect(await reminders(tx, cartId)).toHaveLength(0);
      const later = at(2); // coșul stă de 61 de minute
      const run = await queueAbandonedCartReminders(tx, { now: later, settings });
      expect(run.queued).toBe(1);
      const rows = await reminders(tx, cartId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ step: 1, status: "queued", userId: customer.id });
      const outbox = await mails(tx, customer.email);
      expect(outbox).toHaveLength(1);
      expect(outbox[0]).toMatchObject({ template: "marketing.abandoned_cart_1", status: "queued" });
      expect(JSON.stringify(outbox[0]?.data)).toBe(JSON.stringify({ reminderId: rows[0]!.id }));
      // a doua rulare nu mai face nimic
      expect(await queueAbandonedCartReminders(tx, { now: later, settings })).toMatchObject({
        queued: 0,
      });
      expect(await reminders(tx, cartId)).toHaveLength(1);
      expect(await mails(tx, customer.email)).toHaveLength(1);
    });
  });

  it("pașii 2 și 3 pleacă la pragurile lor, câte unul, fiecare o singură dată", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, cartId } = await ready(tx, 61);
      const settings = settingsOf();
      await queueAbandonedCartReminders(tx, { now: NOW, settings });
      await queueAbandonedCartReminders(tx, { now: at(1380), settings }); // 1441 min
      await queueAbandonedCartReminders(tx, { now: at(1380), settings });
      await queueAbandonedCartReminders(tx, { now: at(4260), settings }); // 4321 min
      await queueAbandonedCartReminders(tx, { now: at(4260), settings });
      const rows = await reminders(tx, cartId);
      expect(rows.map((row) => [row.step, row.status])).toEqual([
        [1, "queued"],
        [2, "queued"],
        [3, "queued"],
      ]);
      const outbox = await mails(tx, customer.email);
      expect(outbox.map((mail) => mail.template)).toEqual([
        "marketing.abandoned_cart_1",
        "marketing.abandoned_cart_2",
        "marketing.abandoned_cart_3",
      ]);
      expect(new Set(outbox.map((mail) => mail.eventKey)).size).toBe(3);
    });
  });

  it("fără rafală: dacă mai mulți pași sunt datorați deodată, pleacă doar cel mai mare, ceilalți sunt «depășiți»", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, cartId } = await ready(tx, 4400);
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      const rows = await reminders(tx, cartId);
      expect(rows.map((row) => [row.step, row.status, row.skipReason])).toEqual([
        [1, "skipped", "superseded"],
        [2, "skipped", "superseded"],
        [3, "queued", null],
      ]);
      expect(await mails(tx, customer.email)).toHaveLength(1);
    });
  });

  it("pașii vin din setări (minute): 1, 2 și 3 minute", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { cartId } = await ready(tx, 0);
      const settings = settingsOf({ stepsMinutes: [1, 2, 3] });
      expect((await queueAbandonedCartReminders(tx, { now: at(1), settings })).queued).toBe(1);
      expect((await queueAbandonedCartReminders(tx, { now: at(2), settings })).queued).toBe(1);
      expect((await queueAbandonedCartReminders(tx, { now: at(3), settings })).queued).toBe(1);
      expect((await reminders(tx, cartId)).map((row) => row.step)).toEqual([1, 2, 3]);
    });
  });

  it("un coș mai vechi decât maxCartAgeDays nu primește nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { cartId } = await ready(tx, 60 * 24 * 15);
      await queueAbandonedCartReminders(tx, {
        now: NOW,
        settings: settingsOf({ maxCartAgeDays: 14 }),
      });
      expect(await reminders(tx, cartId)).toHaveLength(0);
    });
  });
});

describe("cine primește și cine nu", () => {
  it.each([
    [
      "fără preferințe salvate",
      async (tx: TestTx, id: string) => tx.customerPreference.deleteMany({ where: { userId: id } }),
    ],
    [
      "acord retras din cont",
      async (tx: TestTx, id: string) => setMarketingConsent(tx, id, false, NOW),
    ],
    [
      "abonat dezabonat (linkul din email)",
      async (tx: TestTx, id: string) =>
        tx.newsletterSubscriber.updateMany({
          where: { userId: id },
          data: { status: "unsubscribed", unsubscribedAt: NOW },
        }),
    ],
    [
      "email neverificat",
      async (tx: TestTx, id: string) =>
        tx.user.update({ where: { id }, data: { emailVerified: false } }),
    ],
    [
      "cont anonimizat",
      async (tx: TestTx, id: string) =>
        tx.user.update({ where: { id }, data: { anonymizedAt: NOW } }),
    ],
  ])("%s: nimic nu pleacă, nu se scrie niciun rând", async (_name, change) => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, cartId } = await ready(tx, 120);
      await change(tx, customer.id);
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      expect(await reminders(tx, cartId)).toHaveLength(0);
      expect(await mails(tx, customer.email)).toHaveLength(0);
    });
  });

  it("oaspetele (coș fără cont) nu primește nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await warehouse(tx);
      const item = await product(tx);
      const cartId = await cartOf(tx, null, [item.variantId], 120);
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      expect(await reminders(tx, cartId)).toHaveLength(0);
    });
  });

  it("coș gol sau expirat: nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await warehouse(tx);
      const customer = await consenting(tx);
      const empty = await cartOf(tx, customer.id, [], 120);
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      expect(await reminders(tx, empty)).toHaveLength(0);
      await tx.cartItem.deleteMany({ where: { cartId: empty } });
      const other = await consenting(tx);
      const item = await product(tx);
      const expired = await cartOf(tx, other.id, [item.variantId], 120);
      await tx.cart.update({ where: { id: expired }, data: { expiresAt: at(-10) } });
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      expect(await reminders(tx, expired)).toHaveLength(0);
    });
  });

  it("flag oprit: nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, cartId } = await ready(tx, 120);
      await queueAbandonedCartReminders(tx, {
        now: NOW,
        settings: settingsOf({ featureOn: false }),
      });
      expect(await reminders(tx, cartId)).toHaveLength(0);
      expect(await mails(tx, customer.email)).toHaveLength(0);
    });
  });

  it("comandă plasată după ultima modificare a coșului: nu pleacă nimic (se consemnează «order_placed»)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, item, cartId } = await ready(tx, 120);
      await createOrder(tx, {
        customerId: customer.id,
        email: customer.email,
        products: [{ variantId: item.variantId }],
        placedAt: at(-30),
      });
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      const rows = await reminders(tx, cartId);
      expect(rows.map((row) => [row.step, row.status, row.skipReason])).toEqual([
        [1, "skipped", "order_placed"],
      ]);
      expect(await mails(tx, customer.email)).toHaveLength(0);
    });
  });

  it("o comandă mai veche decât ultima modificare a coșului nu închide episodul", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, item, cartId } = await ready(tx, 120);
      await createOrder(tx, {
        customerId: customer.id,
        email: customer.email,
        products: [{ variantId: item.variantId }],
        placedAt: at(-1000),
      });
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      expect((await reminders(tx, cartId))[0]).toMatchObject({ step: 1, status: "queued" });
    });
  });
});

/** O sumă scrisă (cu două zecimale sau cu moneda) ori un cupon. */
const PRICE_OR_COUPON = /\bRON\b|\blei\b|cupon|coupon|\d+[.,]\d{2}/i;

/**
 * Textul din datele emailului în care se caută sume și cupoane: toate câmpurile, FĂRĂ adresele (linkul de dezabonare și antetul
 * `List-Unsubscribe` poartă un cod aleatoriu, care poate arăta ca un preț). Forma adreselor se verifică separat.
 */
const priceOrCouponText = (prepared: object) =>
  JSON.stringify(prepared).replace(/https?:\/\/[^\s"<>\\]+/g, "");

describe("garda «fără prețuri și fără cupon» din emailul de coș", () => {
  // Codul de dezabonare e aleatoriu: o dată a ieșit «…prxs3.03I5a…», iar «3.03» a fost citit drept preț. Aici e fix.
  const link =
    "https://magazin.exemplu/dezabonare-newsletter/cmxmdkpd3003pl60jw47prxs3.03I5aXp-EZkb";
  const oneClick = "https://magazin.exemplu/api/dezabonare-newsletter/cmx3.03I5aXp-lei.19,90";
  const email = {
    kind: "ready",
    to: "client-fc5f02c13a1a@exemplu.test",
    step: 1,
    vars: {
      client: "Maria Popescu",
      produse: "Pompă A, Filtru B",
      link: "https://magazin.exemplu/cos",
      dezabonare: link,
    },
    headers: {
      "List-Unsubscribe": `<${oneClick}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };

  it("linkurile și antetele nu sunt prețuri, oricât ar arăta codul de dezabonare a sumă", () => {
    expect(priceOrCouponText(email)).not.toMatch(PRICE_OR_COUPON);
  });

  it("o sumă sau un cupon în orice alt câmp, inclusiv unul nou, tot se prinde", () => {
    const leaks = [
      { ...email, vars: { ...email.vars, produse: "Pompă A 199,00 lei" } },
      { ...email, vars: { ...email.vars, produse: "Pompă A, 199.00" } },
      { ...email, vars: { ...email.vars, client: "Maria, ai un cupon" } },
      { ...email, subject: "Coșul tău: 1.250 RON" },
      { ...email, html: `<p>Total 89,90</p><a href="${link}">Dezabonare</a>` },
      { ...email, text: `Renunță: ${link} (199,00 lei)` },
    ];
    for (const leak of leaks) expect(priceOrCouponText(leak)).toMatch(PRICE_OR_COUPON);
  });
});

describe("produsele din coș", () => {
  it("niciun produs disponibil (ciornă): nimic; se consemnează «nothing_purchasable»", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await warehouse(tx);
      const customer = await consenting(tx);
      const draft = await product(tx, { status: "draft" });
      const cartId = await cartOf(tx, customer.id, [draft.variantId], 120);
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      expect((await reminders(tx, cartId)).map((row) => row.skipReason)).toEqual([
        "nothing_purchasable",
      ]);
      expect(await mails(tx, customer.email)).toHaveLength(0);
    });
  });

  it("epuizat (negestionat, «stoc epuizat»): nu se socotește disponibil", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await warehouse(tx);
      const customer = await consenting(tx);
      const gone = await product(tx);
      await tx.product.update({ where: { id: gone.id }, data: { stockStatus: "outofstock" } });
      const cartId = await cartOf(tx, customer.id, [gone.variantId], 120);
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      expect((await reminders(tx, cartId))[0]?.skipReason).toBe("nothing_purchasable");
    });
  });

  it("emailul numește doar produsele disponibile, cel mult trei, fără dubluri, fără prețuri și fără cupon", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await warehouse(tx);
      const customer = await consenting(tx);
      const names = ["Pompă A", "Filtru B", "Liner C", "Robot D"];
      const variants: string[] = [];
      for (const title of names) variants.push((await product(tx, { title })).variantId);
      variants.push((await product(tx, { title: "Produs retras", status: "draft" })).variantId);
      const cartId = await cartOf(tx, customer.id, variants, 120);
      await enableFlag(tx);
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      const row = (await reminders(tx, cartId))[0]!;
      const prepared = await prepareAbandonedCartEmail(tx, {
        reminderId: row.id,
        recipient: customer.email,
        appKey: APP_KEY,
        appUrl: APP_URL,
        now: NOW,
      });
      expect(prepared.kind).toBe("ready");
      if (prepared.kind !== "ready") return;
      const listed = prepared.vars.produse.split(", ");
      expect(listed).toHaveLength(3);
      for (const title of listed) expect(names).toContain(title);
      expect(prepared.vars.produse).not.toContain("retras");
      // nicio sumă și niciun cod în datele emailului
      expect(priceOrCouponText(prepared)).not.toMatch(PRICE_OR_COUPON);
      expect(prepared.vars.dezabonare).toMatch(
        /^https:\/\/magazin\.exemplu\/dezabonare-newsletter\/[\w.-]+$/,
      );
      expect(prepared.vars.link).toBe("https://magazin.exemplu/cos");
      expect(prepared.step).toBe(1);
    });
  });
});

describe("episodul, modificarea coșului și pauza dintre serii", () => {
  it("coșul modificat închide episodul: pasul 2 al episodului vechi nu mai pleacă la trimitere", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, cartId } = await ready(tx, 61);
      await enableFlag(tx);
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      const first = (await reminders(tx, cartId))[0]!;
      // clientul schimbă coșul după punerea în coadă a pasului 1
      await tx.$executeRaw`UPDATE cart SET "updatedAt" = ${at(5)} WHERE id = ${cartId}`;
      const prepared = await prepareAbandonedCartEmail(tx, {
        reminderId: first.id,
        recipient: customer.email,
        appKey: APP_KEY,
        appUrl: APP_URL,
        now: at(6),
      });
      expect(prepared).toEqual({ kind: "skip", reason: "coșul s-a modificat sau a dispărut" });
      // iar episodul NOU începe de la ultima modificare: nimic nu e datorat încă
      expect(
        (await queueAbandonedCartReminders(tx, { now: at(6), settings: settingsOf() })).queued,
      ).toBe(0);
    });
  });

  it("pauza dintre serii: după un memento TRIMIS, un episod nou al aceluiași client așteaptă minDaysBetweenSeries zile", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, item, cartId } = await ready(tx, 61);
      const settings = settingsOf();
      await queueAbandonedCartReminders(tx, { now: NOW, settings });
      await tx.abandonedCartReminder.updateMany({
        where: { cartId },
        data: { status: "sent", sentAt: NOW },
      });
      // clientul modifică coșul (episod nou) și îl lasă din nou
      await tx.$executeRaw`UPDATE cart SET "updatedAt" = ${at(120)} WHERE id = ${cartId}`;
      await tx.cartItem.create({
        data: { cartId, variantId: (await product(tx)).variantId, quantity: 10_000n },
      });
      void item;
      await tx.$executeRaw`UPDATE cart SET "updatedAt" = ${at(120)} WHERE id = ${cartId}`;
      const run = await queueAbandonedCartReminders(tx, { now: at(200), settings });
      expect(run.queued).toBe(0);
      const rows = await reminders(tx, cartId);
      expect(rows.map((row) => [row.step, row.status, row.skipReason])).toEqual([
        [1, "sent", null],
        [1, "skipped", "series_pause"],
      ]);
      expect(await mails(tx, customer.email)).toHaveLength(1);
    });
  });
});

describe("reverificarea la trimitere", () => {
  async function queued(tx: TestTx) {
    const ctx = await ready(tx, 120);
    await enableFlag(tx);
    await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
    const row = (await reminders(tx, ctx.cartId))[0]!;
    const input = {
      reminderId: row.id,
      recipient: ctx.customer.email,
      appKey: APP_KEY,
      appUrl: APP_URL,
      now: NOW,
    };
    return { ...ctx, row, input };
  }

  it("totul în regulă: gata, cu linkul de dezabonare semnat și antetele de dezabonare", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { input, customer } = await queued(tx);
      const prepared = await prepareAbandonedCartEmail(tx, input);
      expect(prepared.kind).toBe("ready");
      if (prepared.kind !== "ready") return;
      expect(prepared.to).toBe(customer.email);
      const token = prepared.vars.dezabonare.split("/").pop();
      expect(
        prepared.vars.dezabonare.startsWith("https://magazin.exemplu/dezabonare-newsletter/"),
      ).toBe(true);
      expect(verifyNewsletterUnsubscribeToken(APP_KEY, token).ok).toBe(true);
      expect(prepared.headers["List-Unsubscribe"]).toContain("/api/dezabonare-newsletter/");
      expect(prepared.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    });
  });

  it.each([
    [
      "acord retras",
      async (tx: TestTx, c: { customer: { id: string } }) =>
        setMarketingConsent(tx, c.customer.id, false, NOW),
    ],
    [
      "dezabonat",
      async (tx: TestTx, c: { customer: { id: string } }) =>
        tx.newsletterSubscriber.updateMany({
          where: { userId: c.customer.id },
          data: { status: "unsubscribed", unsubscribedAt: NOW },
        }),
    ],
    [
      "comandă plasată",
      async (
        tx: TestTx,
        c: { customer: { id: string; email: string }; item: { variantId: string } },
      ) => {
        await createOrder(tx, {
          customerId: c.customer.id,
          email: c.customer.email,
          products: [{ variantId: c.item.variantId }],
          placedAt: at(1),
        });
      },
    ],
    [
      "coș golit",
      async (tx: TestTx, c: { cartId: string }) => {
        await tx.cartItem.deleteMany({ where: { cartId: c.cartId } });
      },
    ],
    [
      "coș șters",
      async (tx: TestTx, c: { cartId: string }) => {
        await tx.cart.delete({ where: { id: c.cartId } });
      },
    ],
    [
      "produs retras",
      async (tx: TestTx, c: { item: { id: string } }) => {
        await tx.product.update({ where: { id: c.item.id }, data: { status: "draft" } });
      },
    ],
    [
      "flag oprit",
      async (tx: TestTx) => {
        await tx.featureFlag.upsert({
          where: { key: "abandonedCart" },
          create: { key: "abandonedCart", enabled: false },
          update: { enabled: false },
        });
      },
    ],
  ])("%s între punerea în coadă și trimitere: emailul se omite", async (_name, change) => {
    await inRolledBackTransaction(db, async (tx) => {
      const ctx = await queued(tx);
      await tx.featureFlag.upsert({
        where: { key: "abandonedCart" },
        create: { key: "abandonedCart", enabled: true },
        update: { enabled: true },
      });
      await (change as (tx: TestTx, c: typeof ctx) => Promise<unknown>)(tx, ctx);
      expect((await prepareAbandonedCartEmail(tx, { ...ctx.input, now: at(2) })).kind).toBe("skip");
    });
  });

  it("preferința din cont retrasă direct (abonatul rămas confirmat): niciun memento nou, iar cel din coadă se omite", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const ctx = await queued(tx);
      await tx.customerPreference.update({
        where: { userId: ctx.customer.id },
        data: { marketingOptIn: false },
      });
      expect((await prepareAbandonedCartEmail(tx, { ...ctx.input, now: at(2) })).kind).toBe("skip");
      const other = await consenting(tx);
      const item = await product(tx);
      const cartId = await cartOf(tx, other.id, [item.variantId], 120);
      await tx.customerPreference.update({
        where: { userId: other.id },
        data: { marketingOptIn: false },
      });
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      expect(await reminders(tx, cartId)).toHaveLength(0);
    });
  });

  it("destinatar schimbat sau mementou care nu mai e în coadă: omis", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const ctx = await queued(tx);
      await tx.featureFlag.upsert({
        where: { key: "abandonedCart" },
        create: { key: "abandonedCart", enabled: true },
        update: { enabled: true },
      });
      expect(
        (await prepareAbandonedCartEmail(tx, { ...ctx.input, recipient: "altcineva@exemplu.test" }))
          .kind,
      ).toBe("skip");
      await tx.abandonedCartReminder.update({
        where: { id: ctx.row.id },
        data: { status: "sent", sentAt: NOW },
      });
      expect((await prepareAbandonedCartEmail(tx, ctx.input)).kind).toBe("skip");
    });
  });
});

describe("reconcile și ciclul jobului", () => {
  it("soarta emailului din outbox se consemnează pe memento: trimis sau omis", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, cartId } = await ready(tx, 120);
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      const dispatch = (await mails(tx, customer.email))[0]!;
      await tx.emailDispatch.update({
        where: { id: dispatch.id },
        data: { status: "sent", sentAt: at(1) },
      });
      expect(await reconcileAbandonedCartReminders(tx, at(2))).toEqual({ sent: 1, skipped: 0 });
      expect((await reminders(tx, cartId))[0]).toMatchObject({ status: "sent" });
      expect((await reminders(tx, cartId))[0]?.sentAt?.getTime()).toBe(at(1).getTime());
    });
  });

  it("emailul omis la trimitere se consemnează «skipped / email_skipped»", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, cartId } = await ready(tx, 120);
      await queueAbandonedCartReminders(tx, { now: NOW, settings: settingsOf() });
      const dispatch = (await mails(tx, customer.email))[0]!;
      await tx.emailDispatch.update({ where: { id: dispatch.id }, data: { status: "skipped" } });
      await reconcileAbandonedCartReminders(tx, at(2));
      expect((await reminders(tx, cartId))[0]).toMatchObject({
        status: "skipped",
        skipReason: "email_skipped",
      });
    });
  });

  it("ciclul jobului cu flag oprit nu face nimic; cu flag pornit pune în coadă", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { cartId } = await ready(tx, 120);
      await tx.featureFlag.deleteMany({ where: { key: "abandonedCart" } });
      expect(await runAbandonedCartCycle(tx, NOW)).toMatchObject({ queued: 0, skipped: 0 });
      expect(await reminders(tx, cartId)).toHaveLength(0);
      await tx.featureFlag.upsert({
        where: { key: "abandonedCart" },
        create: { key: "abandonedCart", enabled: true },
        update: { enabled: true },
      });
      expect((await runAbandonedCartCycle(tx, NOW)).queued).toBeGreaterThanOrEqual(1);
      expect(await reminders(tx, cartId)).toHaveLength(1);
    });
  });
});
