/**
 * Coș, cupon și finalizare. Comenzile se fac cu adresa de email de probă și doar cu metode fără bani luați pe loc
 * (ramburs, transfer bancar). Dacă la finalizare apare altă metodă, toată proba se oprește.
 */
import type { Page } from "@playwright/test";

import {
  click,
  doubleClick,
  expect,
  expectNoSideScroll,
  pickOption,
  type Session,
} from "../browser";
import { StopRun, type Probe } from "../runner";
import { paymentStops } from "../safety";
import { editProduct, lei, product, setStatus } from "./catalog";

const drawer = (page: Page) => page.locator("[data-cart-drawer]");

export async function addToCart(session: Session, page: Page): Promise<void> {
  await session.goto(page, `/produs/${product(session).slug}`);
  await click(page.locator("[data-add-button]"));
  await expect(drawer(page).locator("[data-cart-line]").first()).toBeVisible();
}

export async function openCart(session: Session, page: Page): Promise<void> {
  await session.goto(page, "/cos");
  await expect(page.locator("[data-cart-panel='page']")).toBeVisible();
}

interface Order {
  method: "cod" | "bank_transfer";
  county?: string;
  locality?: string;
  /** Cupon aplicat în coș înainte de finalizare. */
  coupon?: string;
  doubleSubmit?: boolean;
  keepBanner?: boolean;
  /** Se oprește la pasul de plată, fără să plaseze comanda. */
  stopBeforeSubmit?: boolean;
}

const step = (page: Page, id: string) => page.locator(`[data-step="${id}"]`);
const next = (page: Page, id: string) => click(page.locator(`[data-continue="${id}"]`));

/** Finalizarea cap-coadă; întoarce numărul comenzii (sau `null` dacă s-a oprit înainte de plasare). */
export async function checkout(session: Session, page: Page, order: Order): Promise<string | null> {
  await addToCart(session, page);
  await openCart(session, page);
  if (order.coupon) {
    const field = page.locator("main [data-coupon-field]");
    await field.getByLabel("Codul cuponului").fill(order.coupon.toLowerCase());
    await click(field.locator("[data-coupon-apply]"));
    await expect(field.locator('[data-coupon-status="applied"]')).toContainText(order.coupon);
  }
  await click(page.locator("main [data-checkout]"));
  await expect(page.getByRole("heading", { level: 1, name: "Finalizează comanda" })).toBeVisible();

  await step(page, "contact").getByLabel("Adresa de email").fill(session.config.probeEmail);
  await step(page, "contact").getByLabel("Telefon").fill("0722 123 456");
  await next(page, "contact");
  const delivery = step(page, "delivery");
  await delivery.getByLabel("Nume și prenume").fill(`Client ${session.data.tag}`);
  await pickOption(delivery.getByLabel("Județ"), order.county ?? "Alba");
  await pickOption(delivery.getByLabel("Localitate"), order.locality ?? "Alba Iulia");
  await delivery
    .getByLabel("Strada, numărul, blocul, apartamentul")
    .fill(`Str. Probei 1 (${session.data.tag})`);
  await delivery.getByLabel("Cod poștal").fill("510005");
  await next(page, "delivery");
  const shipping = step(page, "shipping");
  const unavailable = shipping.locator("[data-shipping-unavailable]");
  await expect(shipping.locator("[data-offer]").or(unavailable).first()).toBeVisible();
  session.data.offers = await shipping.locator("[data-offer]").allInnerTexts();
  session.data.deliveryUnavailable = (await unavailable.count()) > 0;
  // fără nicio ofertă (nici ridicare) nu se poate trece de livrare: se spune de ce, nu «element negăsit»
  expect(
    session.data.offers.length,
    "La finalizare scrie «Livrarea nu e disponibilă momentan»: completează tarifele de livrare (Setări → Zone de livrare) și rulează din nou proba",
  ).toBeGreaterThan(0);
  const chosen = shipping.locator('[data-offer]:not([data-offer="pickup"]) input');
  await ((await chosen.count()) > 0 ? chosen : shipping.locator("[data-offer] input"))
    .first()
    .check();
  await next(page, "shipping");
  await expect(step(page, "billing")).toBeVisible();
  await next(page, "billing");

  const payment = step(page, "payment");
  await expect(payment.locator("[data-method]").first()).toBeVisible();
  const methods = await payment
    .locator("[data-method]")
    .evaluateAll((elements) => elements.map((el) => el.getAttribute("data-method") ?? ""));
  const stops = paymentStops(methods);
  if (stops.length > 0) throw new StopRun(stops.join(" "));
  await payment.locator(`[data-method="${order.method}"] input`).check();
  await next(page, "payment");
  const terms = page.getByRole("checkbox", { name: /Am citit și sunt de acord/ });
  await expect(page.locator("main")).toContainText("lei");
  await expect(page.locator("main")).not.toContainText(" RON");
  if (order.stopBeforeSubmit) return null;
  await terms.check();
  const submit = page.locator("[data-checkout-submit]");
  await (order.doubleSubmit ? doubleClick(submit) : click(submit));
  await page.waitForURL(/\/comanda\/confirmare/, { timeout: 45_000 });
  await expect(page.locator("[data-order-confirmation]")).toBeVisible();
  session.data.confirmation = await page.locator("main").innerText();
  const text = await page.locator("[data-order-number]").innerText();
  // numărul poate avea sau nu prefix («WEB-000001» sau «000001»)
  const number = /(?:[A-Z0-9]+-)?\d{4,}/.exec(text)?.[0];
  expect(number, "numărul comenzii").toBeTruthy();
  return number ?? null;
}

export const shopProbes: Probe<Session>[] = [
  {
    id: "cos",
    title: "Coș: cantitate, păstrare, telefon, ascuns de motoarele de căutare",
    needs: ["produs"],
    async run(session) {
      const page = await session.visitor();
      await addToCart(session, page);
      await click(drawer(page).getByRole("button", { name: "Închide coșul" }));
      await click(page.locator("[data-add-button]"));
      await expect(drawer(page).locator("[data-line-quantity]")).toContainText("2");
      await openCart(session, page);
      await expect(page.locator("main")).toContainText(lei(product(session).price * 2));
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
      await page.reload();
      await expect(page.locator("main [data-cart-line]")).toHaveCount(1);
      await page.setViewportSize({ width: 390, height: 844 });
      await expectNoSideScroll(page);
      await click(page.locator("main [data-checkout]"));
      await page.waitForURL(/\/checkout/);
    },
  },
  {
    id: "card-cos",
    title: "«Adaugă în coș» direct de pe cardul produsului",
    needs: ["produs"],
    async run(session) {
      const page = await session.visitor();
      const { title, slug } = product(session);
      await session.goto(page, `/cautare?q=${encodeURIComponent(session.data.tag)}`);
      const card = page
        .locator("article", { has: page.locator(`a[href="/produs/${slug}"]`) })
        .first();
      const add = card.getByRole("button", { name: `Adaugă în coș: ${title}` });
      await click(add);
      await expect(drawer(page).locator("[data-line-quantity]")).toContainText("1");
      await click(drawer(page).getByRole("button", { name: "Închide coșul" }));
      await click(add);
      await expect(drawer(page).locator("[data-line-quantity]")).toContainText("2");
    },
  },
  {
    id: "cos-schimbari",
    title: "Coșul vede prețul schimbat și produsul scos din vânzare",
    needs: ["produs"],
    async run(session) {
      const visitor = await session.visitor();
      await addToCart(session, visitor);
      const admin = await session.admin();
      const item = product(session);
      const setPrice = async (value: number) => {
        await editProduct(session, admin, "?tab=preturi");
        await admin.getByLabel("Preț (lei, cu TVA)").fill(lei(value));
        await click(admin.getByRole("button", { name: "Salvează", exact: true }));
        await expect(admin.getByRole("status").filter({ hasText: "salvate" })).toBeVisible();
      };
      const raised = item.price + 1000;
      await setPrice(raised);
      try {
        await openCart(session, visitor);
        await expect(visitor.locator("main")).toContainText("Prețul s-a schimbat");
        await expect(visitor.locator("main")).toContainText(lei(raised));
        await click(visitor.getByRole("button", { name: "Am înțeles" }).first());
        await setStatus(session, admin, "draft");
        await openCart(session, visitor);
        await expect(visitor.getByRole("button", { name: /Scoate din coș/ }).first()).toBeVisible();
      } finally {
        await setStatus(session, admin, "active");
        await setPrice(item.price);
      }
    },
  },
  {
    id: "cupon",
    title: "Cupon: cod greșit, creare, aplicare în coș",
    needs: ["produs"],
    async run(session) {
      const code = session.data.tag.replace(/[^A-Z0-9]/g, "");
      const admin = await session.admin();
      await session.goto(admin, "/admin/marketing/reduceri");
      await click(admin.getByRole("link", { name: "Cupon nou" }).first());
      await admin.getByLabel("Nume intern").fill(`Cupon ${session.data.tag}`);
      await admin.getByLabel("Cod", { exact: true }).fill(code);
      await admin.getByLabel("Procent (%)").fill("10");
      await click(admin.getByRole("button", { name: "Creează cuponul" }));
      await expect(admin.locator("[data-discount-status]").first()).toBeVisible();
      session.data.coupon = code;

      const page = await session.visitor();
      await addToCart(session, page);
      await openCart(session, page);
      const field = page.locator("main [data-coupon-field]");
      await field.getByLabel("Codul cuponului").fill("NU-EXISTA-ACEST-COD");
      await click(field.locator("[data-coupon-apply]"));
      await expect(field.locator("[data-coupon-error]")).toContainText(/cupon|cod/i);
      await field.getByLabel("Codul cuponului").fill(code.toLowerCase());
      await click(field.locator("[data-coupon-apply]"));
      // motorul rotunjește o singură dată, linia redusă; reducerea este diferența
      const { price } = product(session);
      await expect(page.locator("main [data-summary-coupon]")).toContainText(
        lei(price - Math.round((price * 9) / 10)),
      );
    },
  },
  {
    id: "checkout-validare",
    title: "Finalizare până la plată: județ fără diacritice, metode de plată permise",
    needs: ["produs"],
    async run(session) {
      const page = await session.visitor();
      await addToCart(session, page);
      await openCart(session, page);
      await click(page.locator("main [data-checkout]"));
      await next(page, "contact");
      await expect(step(page, "contact").locator("[aria-invalid=true]").first()).toBeVisible();
      await step(page, "contact").getByLabel("Adresa de email").fill(session.config.probeEmail);
      await step(page, "contact").getByLabel("Telefon").fill("0722 123 456");
      await next(page, "contact");
      const county = step(page, "delivery").getByLabel("Județ");
      await click(county);
      await county.fill("timis");
      await county.press("ArrowDown");
      await county.press("Enter");
      await expect(county).toHaveValue("Timiș");
      const phone = await session.visitor({ device: "telefon" });
      await checkout(session, phone, { method: "cod", stopBeforeSubmit: true });
      await expectNoSideScroll(phone);
    },
  },
  {
    id: "comanda",
    title: "Comandă cu ramburs ca vizitator (apăsat de două ori: o singură comandă)",
    needs: ["produs", "checkout-validare"],
    async run(session) {
      const page = await session.visitor();
      const number = await checkout(session, page, { method: "cod", doubleSubmit: true });
      session.data.orders.ramburs = number ?? "";
      await expect(page.locator("main")).toContainText("lei");

      const admin = await session.admin();
      await session.goto(
        admin,
        `/admin/comenzi?afisare=tabel&q=${encodeURIComponent(number ?? "")}`,
      );
      await expect(admin.locator(`[data-order-row="${number}"]`)).toHaveCount(1);
      await session.goto(
        admin,
        `/admin/comenzi?afisare=tabel&q=${encodeURIComponent(session.config.probeEmail)}`,
      );
      // apăsarea dublă nu a făcut a doua comandă: numele clientului poartă eticheta acestei rulări
      await session.goto(
        admin,
        `/admin/comenzi?afisare=tabel&q=${encodeURIComponent(`Client ${session.data.tag}`)}`,
      );
      await expect(admin.locator("[data-order-row]")).toHaveCount(1);
    },
  },
  {
    id: "comanda-cupon",
    title: "Comandă cu cupon: reducerea apare pe confirmare și în administrare",
    needs: ["cupon", "checkout-validare"],
    async run(session) {
      const code = session.data.coupon ?? "";
      const page = await session.visitor();
      const number = await checkout(session, page, { method: "cod", coupon: code });
      session.data.orders.cupon = number ?? "";
      await expect(page.locator("[data-order-coupon]")).toContainText(code);
      const admin = await session.admin();
      await session.goto(
        admin,
        `/admin/comenzi?afisare=tabel&q=${encodeURIComponent(number ?? "")}`,
      );
      await click(admin.locator(`[data-order-row="${number}"] a`).first());
      await expect(admin.locator("[data-order-coupon]")).toContainText(code);
    },
  },
  {
    id: "comanda-transfer",
    title: "Comandă cu transfer bancar, de pe telefon, cu adresă în București",
    needs: ["produs", "checkout-validare"],
    async run(session) {
      const page = await session.visitor({ device: "telefon" });
      const number = await checkout(session, page, {
        method: "bank_transfer",
        county: "București",
        locality: "București Sectorul 3",
      });
      session.data.orders.transfer = number ?? "";
      await expect(page.locator("main")).toContainText(/transfer/i);
    },
  },
];
