/** Probe publice: sănătate, antete, pagini, legături, subsol, cookie-uri, pagina de negăsit, formulare în română. */
import type { Page } from "@playwright/test";

import { click, expect, expectNoSideScroll, type Device, type Session } from "../browser";
import { SkipProbe, type Probe } from "../runner";

/** Paginile pe care le are orice magazin instalat, fără funcții opționale. */
export const CORE_PAGES = [
  "/",
  "/magazin",
  "/cautare",
  "/contact",
  "/cos",
  "/comanda/urmarire",
  "/retragere",
  "/garantie-legala",
  "/anpc-sal-sol",
  "/autentificare",
  "/inregistrare",
  "/recuperare-parola",
];

const MAX_LINKS = 150;

/** O pagină publică întreagă: titlu, imagini încărcate, fără derulare laterală. */
async function checkPage(session: Session, page: Page, target: string): Promise<void> {
  await session.goto(page, target);
  await expect(page.locator("h1").first()).toBeVisible();
  const broken = await page.evaluate(() =>
    [...document.images]
      .filter((image) => image.complete && image.naturalWidth === 0 && image.src !== "")
      .map((image) => new URL(image.src).pathname),
  );
  expect(broken, "imagini care nu se încarcă").toEqual([]);
  await expectNoSideScroll(page);
}

export const publicProbes: Probe<Session>[] = [
  {
    id: "sanatate",
    title: "Magazinul răspunde (/api/health) și /admin cere autentificarea",
    async run(session) {
      const page = await session.visitor();
      const health = await session.fetch("/api/health");
      expect(health.status).toBe(200);
      const body = JSON.parse(health.text) as { status?: string; version?: string };
      expect(body.status).toBe("ok");
      expect(body.version, "versiunea lipsește").toBeTruthy();
      await session.goto(page, "/admin");
      expect(new URL(page.url()).pathname).toBe("/autentificare");
    },
  },
  {
    id: "antete",
    title: "Antetele de securitate și legătura sigură (https)",
    async run(session) {
      const head = async (target: string) => (await session.fetch(target)).headers;
      const home = await head("/");
      expect(home["x-powered-by"], "antetul X-Powered-By apare").toBeUndefined();
      expect(home["content-security-policy"], "lipsește Content-Security-Policy").toBeTruthy();
      for (const target of ["/cos", "/checkout"]) {
        const headers = await head(target);
        await session.check(target, async () => {
          expect(headers["cache-control"] ?? "").toContain("no-store");
          expect(headers["content-security-policy"] ?? "").toContain("'nonce-");
        });
      }
      const { protocol, hostname, port } = session.base;
      if (protocol === "https:" && port === "" && !hostname.endsWith("localhost")) {
        const plain = await session.fetch(`http://${hostname}/`);
        expect([301, 302, 307, 308]).toContain(plain.status);
        expect(plain.headers["location"] ?? "").toMatch(/^https:\/\//);
      }
    },
  },
  {
    id: "www",
    title: "Adresa cu «www» duce la adresa fără «www»",
    async run(session) {
      const { protocol, hostname, port } = session.base;
      const local = hostname.endsWith("localhost") || /^[0-9.]+$|:/.test(hostname);
      if (protocol !== "https:" || port !== "" || local || hostname.startsWith("www."))
        throw new SkipProbe("Adresa probei nu are o variantă «www» (adresă locală, port sau IP).");
      const response = await session.fetch(`https://www.${hostname}/produse?x=1`).catch(() => null);
      if (!response)
        throw new SkipProbe(`Adresa www.${hostname} nu există (nu e configurată în DNS).`);
      expect([301, 308]).toContain(response.status);
      expect(response.headers["location"]).toBe(`https://${hostname}/produse?x=1`);
    },
  },
  ...(["calculator", "telefon"] satisfies Device[]).map<Probe<Session>>((device) => ({
    id: device === "calculator" ? "pagini-publice" : "pagini-publice-telefon",
    title: `Paginile publice, pe ${device}: fără erori, imagini lipsă sau derulare laterală`,
    async run(session) {
      const page = await session.visitor({ device });
      for (const target of CORE_PAGES)
        await session.check(`${target} (${device})`, () => checkPage(session, page, target));
    },
  })),
  {
    id: "legaturi",
    title: "Legăturile din magazin nu sunt rupte",
    async run(session) {
      const page = await session.visitor();
      const queue = [...CORE_PAGES];
      const seen = new Map<string, string>(queue.map((target) => [target, "lista de pagini"]));
      for (let index = 0; index < queue.length && index < MAX_LINKS; index += 1) {
        const target = queue[index] ?? "/";
        const response = await page.goto(session.url(target), { waitUntil: "domcontentloaded" });
        const status = response?.status() ?? 0;
        if (status >= 400) {
          session.problem(
            `Legătură ruptă: ${target} (cod ${status}), găsită în ${seen.get(target)}`,
          );
          continue;
        }
        // un fișier (de exemplu o imagine SVG cu legături) nu e o pagină de parcurs
        if (!(response?.headers()["content-type"] ?? "").includes("text/html")) continue;
        const links = await page
          .locator("a[href]")
          .evaluateAll((anchors) => anchors.map((anchor) => (anchor as HTMLAnchorElement).href));
        for (const link of links) {
          if (!URL.canParse(link)) {
            session.problem(`Legătură cu adresă nevalidă «${link}» pe pagina ${target}`);
            continue;
          }
          const url = new URL(link);
          if (url.origin !== session.base.origin) continue;
          // fără filtre și pagini de rezultate: altfel lista nu se mai termină
          const path = url.pathname;
          if (path.startsWith("/admin") || path.startsWith("/api")) continue;
          if (!seen.has(path)) {
            seen.set(path, target);
            queue.push(path);
          }
        }
      }
      expect(queue.length, "nu am găsit nicio legătură").toBeGreaterThan(CORE_PAGES.length);
    },
  },
  {
    id: "subsol-legal",
    title: "Subsolul are legăturile cerute de lege",
    async run(session) {
      const page = await session.visitor();
      await session.goto(page, "/");
      const footer = page.getByRole("contentinfo");
      for (const name of ["Retrageți-vă din contract aici", "Garanția legală"])
        await session.check(name, () =>
          expect(footer.getByRole("link", { name }).first()).toBeVisible(),
        );
      await session.check("ANPC", () =>
        expect(footer.locator('a[href*="anpc.ro"]').first()).toBeVisible(),
      );
      await session.check("fără SOL/ODR", async () => {
        await expect(footer.locator('a[href*="ec.europa.eu/consumers/odr"]')).toHaveCount(0);
      });
    },
  },
  {
    id: "cookie",
    title: "Bannerul de cookie-uri: refuz la fel de vizibil, nimic înainte de acord",
    async run(session) {
      for (const device of ["calculator", "telefon"] as const) {
        const page = await session.visitor({ device });
        const foreign: string[] = [];
        page.on("request", (request) => {
          const url = new URL(request.url());
          if (url.protocol.startsWith("http") && url.origin !== session.base.origin)
            foreign.push(url.origin);
        });
        await session.goto(page, "/", { keepBanner: true });
        const banner = page.locator("[data-consent-banner]");
        await expect(banner).toBeVisible();
        const refuse = banner.getByRole("button", { name: "Refuz", exact: true });
        const accept = banner.getByRole("button", { name: "Acceptă tot", exact: true });
        const look = (locator: typeof refuse) =>
          locator.evaluate((element) => {
            const style = getComputedStyle(element);
            return `${style.backgroundColor} ${style.color} ${style.fontSize} ${element.getBoundingClientRect().height}`;
          });
        await session.check(`aspectul butoanelor (${device})`, async () => {
          expect(await look(refuse)).toBe(await look(accept));
        });
        await session.check(`fără alte site-uri înainte de acord (${device})`, async () => {
          expect([...new Set(foreign)]).toEqual([]);
          await expect(page.locator("script[data-consent-script]")).toHaveCount(0);
        });
        await click(refuse);
        await expect(banner).toBeHidden();
        await page.reload();
        await expect(banner).toBeHidden();
        await click(
          page.getByRole("contentinfo").getByRole("button", { name: "Setările cookie-urilor" }),
        );
        await expect(
          page.getByRole("dialog", { name: "Preferințele pentru cookie-uri" }),
        ).toBeVisible();
      }
    },
  },
  {
    id: "pagina-404",
    title: "Adresele inexistente au pagină în română",
    async run(session) {
      const page = await session.visitor();
      await session.goto(page, `/pagina-care-nu-exista-${session.data.tag.toLowerCase()}`, {
        status: 404,
      });
      await expect(page.locator("h1").first()).toBeVisible();
      await expect(page.locator("body")).not.toContainText("This page could not be found");
      const old = await session.fetch("/api/auth/error?error_description=text-de-proba");
      expect(old.status).toBe(404);
      expect(old.text).not.toContain("text-de-proba");

      const admin = await session.admin();
      await session.goto(admin, "/admin/pagina-care-nu-exista", { status: 404 });
      await expect(admin.getByRole("navigation", { name: "Navigare principală" })).toBeVisible();
    },
  },
  {
    id: "formulare-ro",
    title: "Formularele au mesaje proprii în română",
    async run(session) {
      const page = await session.visitor();
      await session.goto(page, "/autentificare");
      await click(page.getByRole("button", { name: "Intră în cont" }));
      await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
      await expect(page.locator("form")).toHaveAttribute("novalidate", "");
      // o adresă care nu există: refuzul nu spune ce anume e greșit și nu blochează niciun cont
      await page.getByLabel("Email").fill(`nu-exista-${session.data.tag.toLowerCase()}@exemplu.ro`);
      await page.getByLabel("Parolă", { exact: true }).fill("parola-gresita-123");
      await click(page.getByRole("button", { name: "Intră în cont" }));
      await expect(page.getByRole("alert").filter({ hasText: /\S/ }).first()).toBeVisible();
      expect(new URL(page.url()).search).not.toContain("parola");
    },
  },
];
