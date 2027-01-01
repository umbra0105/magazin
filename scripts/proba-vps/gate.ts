/**
 * Poarta de siguranță: rulează înaintea oricărei probe și a oricărei scrieri. Autentifică contul de probă, apoi citește din
 * ecranele pe care el le vede dacă există chei reale (plată, facturare, curier) ori destinatari interni de email. Orice nu se
 * poate citi contează ca motiv de oprire.
 */
import type { Page } from "@playwright/test";

import { click, expect, type BrowserHost, type Session } from "./browser";
import {
  JOURNAL_ACTIONS,
  journalStops,
  recipientStops,
  surfaceStops,
  type JournalEntry,
  type Surfaces,
} from "./safety";

const EMAILS = /[^\s"'[\],;«»]+@[^\s"'[\],;«»]+/g;
const MAX_PAGES = 5;

async function signIn(session: Session, page: Page): Promise<string | null> {
  await session.goto(page, `/autentificare?next=${encodeURIComponent("/admin")}`);
  await page.getByLabel("Email").fill(session.config.accountEmail);
  await page.getByLabel("Parolă", { exact: true }).fill(session.config.password);
  await click(page.getByRole("button", { name: "Intră în cont" }));
  const arrived = await page
    .waitForURL((url) => url.pathname === "/admin", { timeout: 30_000 })
    .then(() => true)
    .catch(() => false);
  if (arrived) return null;
  return "Nu m-am putut autentifica în administrare cu contul de probă (parolă greșită, email neconfirmat sau verificare în doi pași activă).";
}

/** Rândurile jurnalului cu o acțiune anume (cele reușite). `null` = ecranul nu se poate citi. */
async function journal(
  session: Session,
  page: Page,
  query: Record<string, string>,
): Promise<(JournalEntry & { href: string })[] | null> {
  const rows: (JournalEntry & { href: string })[] = [];
  for (let number = 1; number <= MAX_PAGES; number += 1) {
    const params = new URLSearchParams({ ...query, pagina: String(number) });
    await session.goto(page, `/admin/jurnal?${params.toString()}`);
    if ((await page.locator("[data-audit-filters]").count()) === 0) return null;
    const found = await page.locator("tr[data-audit-row]").evaluateAll((elements) =>
      elements.map((row) => {
        const cells = row.querySelectorAll("td");
        const id = cells[3]?.querySelector("span")?.textContent?.trim() ?? "";
        return {
          action: row.getAttribute("data-audit-row") ?? "",
          entityId: id,
          href: row.querySelector("a")?.getAttribute("href") ?? "",
        };
      }),
    );
    rows.push(...found);
    if ((await page.getByRole("link", { name: "Pagina următoare" }).count()) === 0) break;
    // pagina a cincea plină înseamnă mai mult decât putem verifica
    if (number === MAX_PAGES) return null;
  }
  return rows;
}

async function recipients(session: Session, page: Page): Promise<string[] | "unreadable"> {
  const rows = await journal(session, page, {
    actiune: "settings.update",
    id: "email.internalRecipients",
    rezultat: "success",
  });
  if (rows === null) return "unreadable";
  const latest = rows[0];
  if (!latest) return [];
  await session.goto(page, latest.href);
  const cell = page.locator("tr[data-audit-field] td").nth(2);
  if ((await cell.count()) === 0) return "unreadable";
  const after = (await cell.innerText()).trim();
  const found = after.match(EMAILS) ?? [];
  if (found.length === 0 && !["[]", "—", "", '""'].includes(after.replace(/\s/g, "")))
    return "unreadable";
  return found;
}

async function surfaces(session: Session, page: Page): Promise<Surfaces> {
  let carrier: Surfaces["carrier"] = "unreadable";
  await session.goto(page, "/admin/comenzi/expedieri");
  if ((await page.locator("[data-bulk-shipments]").count()) > 0)
    carrier =
      (await page
        .locator("[data-bulk-shipments] [role=note]")
        .filter({ hasText: "Niciun curier activ" })
        .count()) > 0
        ? "none"
        : "active";

  let invoiceProvider: Surfaces["invoiceProvider"] = "unreadable";
  await session.goto(page, "/admin/comenzi/fara-factura");
  if ((await page.locator("[data-uninvoiced-empty]").count()) > 0)
    invoiceProvider = "unknown-empty";
  else if ((await page.locator("[data-uninvoiced-list]").count()) > 0)
    invoiceProvider =
      (await page
        .locator("[data-uninvoiced-list] [role=note]")
        .filter({ hasText: "activează un furnizor de facturare" })
        .count()) > 0
        ? "off"
        : "on";
  return { carrier, invoiceProvider };
}

/** Motivele de oprire; listă goală = proba poate începe. */
export async function safetyGate(host: BrowserHost): Promise<string[]> {
  const session = host.session();
  try {
    const visitor = await session.visitor();
    const health = await visitor.request.get(session.url("/api/health"));
    const body = (await health.json().catch(() => null)) as { status?: string } | null;
    if (health.status() !== 200 || body?.status !== "ok")
      return [`Magazinul nu răspunde sănătos la /api/health (cod ${health.status()}).`];

    const page = await session.visitor();
    const refused = await signIn(session, page);
    if (refused) return [refused];
    await host.remember(page);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();

    const entries: JournalEntry[] = [];
    for (const action of JOURNAL_ACTIONS) {
      const rows = await journal(session, page, { actiune: action, rezultat: "success" });
      if (rows === null)
        return [
          "Contul de probă nu poate citi jurnalul de audit (sau are prea multe rânduri): nu pot verifica dacă există chei reale. Folosește un cont cu rolul «Admin».",
        ];
      entries.push(...rows);
    }
    return [
      ...journalStops(entries),
      ...surfaceStops(await surfaces(session, page)),
      ...recipientStops(await recipients(session, page), session.config.probeEmail),
    ];
  } finally {
    await session.close();
  }
}
