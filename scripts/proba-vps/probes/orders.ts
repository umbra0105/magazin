/** După comandă: urmărire, plată confirmată, expediere, anulare, retragere, exporturi CSV. Doar comenzile probei. */
import type { Page } from "@playwright/test";

import { click, expect, type Session } from "../browser";
import { SkipProbe, type Probe } from "../runner";

function order(session: Session, kind: "ramburs" | "transfer" | "cupon"): string {
  const number = session.data.orders[kind];
  if (!number) throw new SkipProbe("Comanda de probă nu a fost plasată.");
  return number;
}

/** Deschide comanda din administrare, căutată după număr. */
async function openOrder(session: Session, page: Page, number: string): Promise<void> {
  await session.goto(page, `/admin/comenzi?afisare=tabel&q=${encodeURIComponent(number)}`);
  await click(page.locator(`[data-order-row="${number}"] a`).first());
  await expect(page.locator("[data-order-detail]")).toBeVisible();
}

const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });

/** Regula pentru Excel: UTF-16LE cu BOM, coloane separate cu TAB, fără linia «sep=». */
export function expectExcelCsv(buffer: Buffer): string {
  expect([buffer[0], buffer[1]], "fișierul nu e UTF-16LE cu BOM").toEqual([0xff, 0xfe]);
  const text = buffer.subarray(2).toString("utf16le");
  expect(text.startsWith("sep="), "fișierul începe cu «sep=»").toBe(false);
  expect(text.split("\n")[0], "coloanele nu sunt separate cu TAB").toContain("\t");
  return text;
}

export const orderProbes: Probe<Session>[] = [
  {
    id: "urmarire",
    title: "Urmărirea comenzii: doar cu numărul și emailul potrivite",
    needs: ["comanda"],
    async run(session) {
      const number = order(session, "ramburs");
      const page = await session.visitor();
      await session.goto(page, "/comanda/urmarire");
      const form = page.locator("[data-track-form]");
      const message = page.locator("[data-track-message]");
      const search = async (orderNumber: string, email: string) => {
        await form.getByLabel("Numărul comenzii").fill(orderNumber);
        await form.getByLabel("Adresa de email").fill(email);
        await click(form.getByRole("button", { name: "Caută comanda" }));
      };
      await search("PROBA-999999", session.config.probeEmail);
      await expect(message).toContainText("Nu am găsit");
      const wrongNumber = await message.innerText();
      await search(number, "altcineva@exemplu.ro");
      await expect(message).toContainText("Nu am găsit");
      expect(await message.innerText(), "mesajul spune ce anume e greșit").toBe(wrongNumber);
      await search(number, session.config.probeEmail);
      await expect(page.locator("[data-track-result]")).toContainText(number);
    },
  },
  {
    id: "comanda-admin",
    title: "Comanda cu transfer: «Marchează plătit» cere referința din extras",
    needs: ["comanda-transfer"],
    async run(session) {
      const number = order(session, "transfer");
      const admin = await session.admin();
      await openOrder(session, admin, number);
      await click(admin.getByRole("button", { name: "Marchează plătit…" }).first());
      const window = dialog(admin, "Marchează plătit (transfer bancar)");
      await click(window.getByRole("button", { name: "Marchează plătit" }));
      await expect(window).toContainText("Scrie referința din extras");
      await window.getByLabel("Referința din extras").fill(`OP ${session.data.tag}`);
      await click(window.getByRole("button", { name: "Marchează plătit" }));
      await expect(window).toBeHidden();
      await expect(admin.getByRole("button", { name: "Marchează plătit…" })).toHaveCount(0);
      await expect(admin.locator("[data-order-detail]")).toContainText("Plătită");
    },
  },
  {
    id: "expediere",
    title: "Expediere cu AWB scris de mână, apoi livrare",
    needs: ["comanda"],
    async run(session) {
      const number = order(session, "ramburs");
      const admin = await session.admin();
      await openOrder(session, admin, number);
      const panel = admin.locator("[data-shipment-panel]");
      await panel.getByLabel("Transportator").fill("Curier de probă");
      await panel.getByLabel("Număr AWB / document").fill(session.data.tag);
      await click(panel.getByRole("button", { name: "Marchează expediată" }));
      await expect(panel.locator('[data-shipment-status="in_transit"]')).toContainText(
        session.data.tag,
      );
      await click(panel.getByRole("button", { name: "Marchează livrată" }));
      await expect(panel.locator('[data-shipment-status="delivered"]')).toBeVisible();
    },
  },
  {
    id: "anulare",
    title: "Anularea unei comenzi cere motiv și rămâne în cronologie",
    needs: ["comanda-cupon"],
    async run(session) {
      const number = order(session, "cupon");
      const admin = await session.admin();
      await openOrder(session, admin, number);
      await click(admin.getByRole("button", { name: "Anulează comanda…" }));
      const window = dialog(admin, "Anulezi comanda?");
      await click(window.getByRole("button", { name: "Anulează comanda" }));
      await expect(window).toContainText("Scrie motivul anulării");
      await window.getByLabel("Motivul anulării").fill(`Comandă de probă ${session.data.tag}`);
      await click(window.getByRole("button", { name: "Anulează comanda" }));
      await expect(window).toBeHidden();
      await expect(admin.locator("[data-order-detail]")).toContainText("Anulată");
      await expect(admin.locator("[data-timeline]")).toContainText("Comandă anulată de admin");
    },
  },
  {
    id: "retragere",
    title: "Declarația de retragere, legată de comandă și prelucrată",
    needs: ["comanda"],
    async run(session) {
      const number = order(session, "ramburs");
      const name = `Client ${session.data.tag}`;
      const page = await session.visitor();
      await session.goto(page, "/");
      await click(
        page.getByRole("contentinfo").getByRole("link", { name: "Retrageți-vă din contract aici" }),
      );
      await page.getByLabel("Nume și prenume").fill(name);
      await page.getByLabel("Numărul comenzii").fill(number);
      await page.getByLabel("Email pentru confirmare").fill(session.config.probeEmail);
      await click(page.getByRole("button", { name: "Continuă" }));
      await expect(page.locator("[data-withdrawal-summary]")).toContainText(number);
      await click(page.getByRole("button", { name: "Confirmați retragerea" }));
      await expect(page.locator("[data-withdrawal-done]")).toBeVisible();
      await expect(page.locator("[data-withdrawal-number]")).not.toBeEmpty();
      const declaration = (await page.locator("[data-withdrawal-number]").innerText()).trim();

      const admin = await session.admin();
      await session.goto(admin, "/admin/comenzi/retrageri");
      const link = admin
        .locator("[data-withdrawal-row]")
        .getByRole("link", { name: declaration, exact: true });
      await click(link.first());
      const detail = admin.locator("[data-admin-withdrawal]");
      await expect(detail).toContainText(number);
      await admin.getByLabel("Notă internă (opțional)").fill(`Proba ${session.data.tag}`);
      await click(admin.getByRole("button", { name: "Marchează ca prelucrată" }));
      await expect(admin.locator("[data-withdrawal-handled]")).toContainText(session.data.tag);
    },
  },
  {
    id: "export-csv",
    title: "Exporturile de comenzi și de produse se deschid corect în Excel",
    needs: ["comanda"],
    async run(session) {
      const admin = await session.admin();
      // doar comenzile acestei rulări: fișierul rămâne pe calculator, deci fără datele altor clienți
      await session.goto(
        admin,
        `/admin/comenzi?afisare=tabel&q=${encodeURIComponent(`Client ${session.data.tag}`)}`,
      );
      const orders = expectExcelCsv(
        await session.download(admin, () =>
          click(
            admin.getByRole("button", { name: "Exportă CSV" }).filter({ visible: true }).first(),
          ),
        ),
      );
      expect(orders).toContain(order(session, "ramburs"));

      await session.goto(admin, `/admin/produse?q=${encodeURIComponent(session.data.tag)}`);
      await click(admin.getByRole("button", { name: "Exportă…" }));
      const window = dialog(admin, "Exportă produsele");
      // implicit e XLSX; regula pentru Excel e a fișierului CSV
      await window.getByRole("radio", { name: /filtrele curente/ }).check();
      await window.getByRole("radio", { name: /^CSV/ }).check();
      const products = expectExcelCsv(
        await session.download(admin, () =>
          click(window.getByRole("button", { name: "Exportă", exact: true })),
        ),
      );
      expect(products).toContain(session.data.tag);
    },
  },
];
