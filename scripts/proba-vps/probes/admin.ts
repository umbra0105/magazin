/** Administrare: meniul, toate ecranele pe care contul le vede, căutarea de ecrane, drepturi, panou, rapoarte, jurnal. */
import type { Page } from "@playwright/test";

import { click, expect, expectNoSideScroll, type Device, type Session } from "../browser";
import type { Probe } from "../runner";
import { expectExcelCsv } from "./orders";

const GROUPS = [
  "Comenzi",
  "Bani",
  "Produse",
  "Clienți",
  "Promovare",
  "Magazinul meu",
  "Rapoarte",
  "Setări",
];

const EXTRA_SCREENS = [
  "/admin",
  "/admin/produse/nou",
  "/admin/produse/import",
  "/admin/produse/import-nir",
  "/admin/continut/pagini/nou",
  "/admin/contul-meu",
];

const OWNER_ONLY = ["/admin/setari/securitate", "/admin/sistem/actualizari", "/admin/setari/plati"];

const nav = (page: Page) => page.getByRole("navigation", { name: "Navigare principală" });

/** Adresele tuturor ecranelor din meniu, cu grupurile deschise pe rând. */
export async function menuScreens(session: Session, page: Page): Promise<string[]> {
  await session.goto(page, "/admin");
  const found = new Set<string>();
  const collect = async () => {
    for (const href of await nav(page)
      .locator('a[href^="/admin"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? "")))
      found.add(href.split("?")[0] ?? href);
  };
  for (const name of GROUPS) {
    const group = nav(page).getByRole("button", { name, exact: true });
    if ((await group.count()) === 0) continue;
    if ((await group.getAttribute("aria-expanded")) !== "true") await click(group);
    await expect(group).toHaveAttribute("aria-expanded", "true");
    await collect();
  }
  await collect();
  return [...found].sort();
}

export const adminProbes: Probe<Session>[] = [
  {
    id: "meniu-admin",
    title: "Meniul de administrare: 9 intrări, și bara de jos pe telefon",
    async run(session) {
      const page = await session.admin();
      await session.goto(page, "/admin");
      await expect(nav(page).getByRole("link", { name: "Acasă", exact: true })).toBeVisible();
      for (const name of GROUPS)
        await session.check(`intrarea «${name}»`, () =>
          expect(nav(page).getByRole("button", { name, exact: true })).toBeVisible(),
        );
      const phone = await session.admin({ device: "telefon", dark: true });
      await session.goto(phone, "/admin");
      const bar = phone.getByRole("navigation", { name: "Scurtături" });
      for (const name of ["Acasă", "Comenzi", "Produse", "Clienți"])
        await expect(bar.getByRole("link", { name })).toBeVisible();
      await click(bar.getByRole("button", { name: "Deschide meniul" }));
      await expect(nav(phone)).toBeVisible();
      await expectNoSideScroll(phone);
    },
  },
  ...(["calculator", "telefon"] satisfies Device[]).map<Probe<Session>>((device) => ({
    id: device === "calculator" ? "ecrane-admin" : "ecrane-admin-telefon",
    title: `Toate ecranele din administrare, pe ${device}: se deschid fără erori`,
    async run(session) {
      const screens = await menuScreens(session, await session.admin());
      expect(screens.length, "meniul are prea puține ecrane").toBeGreaterThan(20);
      const page = await session.admin({ device, dark: device === "telefon" });
      for (const screen of new Set([...screens, ...EXTRA_SCREENS]))
        await session.check(`${screen} (${device})`, async () => {
          await session.goto(page, screen);
          await expect(page.locator("h1").first()).toBeVisible();
          await expect(page.locator("main")).not.toContainText("A apărut o eroare");
          await expectNoSideScroll(page);
        });
    },
  })),
  {
    id: "cauta-ecran",
    title: "«Caută un ecran» (Ctrl K)",
    async run(session) {
      const page = await session.admin();
      await session.goto(page, "/admin");
      const box = page.getByRole("combobox", { name: "Caută un ecran" });
      await expect(async () => {
        await page.keyboard.press("Control+k");
        await expect(box).toBeVisible({ timeout: 1000 });
      }).toPass();
      await box.fill("facturi");
      await expect(page.getByRole("listbox").getByRole("option").first()).toBeVisible();
      await box.press("Enter");
      await page.waitForURL(/\/admin\/comenzi\/facturi/);
      await expect(page.getByRole("heading", { level: 1 }).first()).toContainText("Facturi");
    },
  },
  {
    id: "drepturi",
    title: "Contul de probă nu ajunge la ecranele proprietarului",
    async run(session) {
      const page = await session.admin();
      const screens = await menuScreens(session, page);
      for (const screen of OWNER_ONLY)
        await session.check(screen, async () => {
          expect(screens, "ecranul proprietarului apare în meniu").not.toContain(screen);
          await page.goto(session.url(screen));
          await expect(page.getByRole("heading", { level: 1 }).first()).toContainText(
            "Acces interzis",
          );
        });
    },
  },
  {
    id: "panou",
    title: "Acasă: indicatori, grafic și starea copiei de siguranță",
    async run(session) {
      const page = await session.admin();
      await session.goto(page, "/admin");
      await session.check("copia de siguranță", async () => {
        const backup = page.locator("[data-backup]").first();
        // pe calculator (certificat local) nu există programare de copie, deci cardul lipsește
        if (session.config.ignoreTls && (await backup.count()) === 0) return;
        await expect(
          backup,
          "Panoul nu arată copia de siguranță: copia zilnică nu este programată pe server",
        ).toBeVisible();
        expect(await backup.innerText()).toMatch(/La zi|Programată/);
      });
      const indicators = page.locator("[data-dashboard-indicators]");
      await expect(indicators.getByRole("heading", { name: "Ultimele 7 zile" })).toBeVisible();
      for (const label of ["Comenzi plasate", "Vânzări", "Valoare medie a comenzii"])
        await session.check(label, () =>
          expect(
            indicators.locator("[data-indicator]").getByText(label, { exact: true }),
          ).toBeVisible(),
        );
      const chart = page.locator("[data-sales-chart]");
      if ((await chart.count()) > 0) {
        await click(chart.getByText("Arată tabelul"));
        await expect(chart.getByRole("table")).toBeVisible();
      }
      await click(indicators.getByRole("link", { name: /Comenzi plasate/ }));
      await page.waitForURL(/\/admin\/rapoarte\/vanzari/);
    },
  },
  {
    id: "rapoarte",
    title: "Raportul de vânzări: perioade, greșeli de dată și descărcare pentru Excel",
    async run(session) {
      const page = await session.admin();
      await session.goto(page, "/admin/rapoarte/vanzari");
      await expect(page.locator("[data-report-cards]")).toBeVisible();
      await click(page.getByRole("link", { name: "Luna trecută" }));
      await page.waitForURL(/perioada=lastMonth/);
      const range = async (from: string, to: string) => {
        await page.getByLabel("De la").fill(from);
        await page.getByLabel("Până la").fill(to);
        await click(page.getByRole("button", { name: "Aplică" }));
      };
      await range("2020-01-01", "2024-01-01");
      await expect(page.locator("#report-period-error")).toContainText("cel mult 400 de zile");
      await range("2030-02-30", "2030-03-01");
      await expect(page.locator("#report-period-error")).toContainText("zile care există");
      await session.goto(page, "/admin/rapoarte/vanzari?perioada=last30");
      const exporter = page.locator("[data-report-export]");
      if ((await exporter.count()) > 0) {
        expectExcelCsv(await session.download(page, () => click(exporter.first())));
      }
    },
  },
  {
    id: "jurnal",
    title: "Jurnalul de audit arată ce s-a făcut, fără parole",
    async run(session) {
      const page = await session.admin();
      for (const action of ["product.create", "auth.signed_in"]) {
        await session.goto(page, `/admin/jurnal?actiune=${action}`);
        const row = page.locator(`tr[data-audit-row="${action}"]`).first();
        await expect(row, `lipsește «${action}» din jurnal`).toBeVisible();
        await click(row.getByRole("link"));
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        const text = await page.locator("main").innerText();
        expect(text.includes(session.config.password), "parola apare în jurnal").toBe(false);
      }
    },
  },
];
