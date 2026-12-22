import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import {
  addUnprocessableMediaJob,
  type FailedJobProbe,
} from "../packages/jobs/src/test-utils/failed-job";
import { assertTestRedis } from "../test/support/test-env";
import { createAccount, login, type Account } from "./support/card-flow";
import { watchCsp } from "./support/csp";

/**
 * Jurnalul de audit și panoul de cozi (Faza 20c), pe build de producție, cu roluri diferite. Lucrarea eșuată e una pe care lucrătorul
 * testelor nu o poate face, pe indexul Redis al testelor. Rulează în proiectul `chromium-orders`: coada de imagini e
 * comună întregii suite.
 */
const JOURNAL = "/admin/jurnal";
const QUEUES = "/admin/sistem/cozi";

test.describe.configure({ mode: "serial", timeout: 120_000 });

let owner: Account;
let admin: Account;
let manager: Account;
let probe: FailedJobProbe;
const jobId = `media-e2e-${randomUUID().slice(0, 8)}`;

function redisUrl(): string {
  const url = process.env["TEST_REDIS_URL"];
  assertTestRedis(url);
  return url as string;
}

test.beforeAll(async ({ request, baseURL }) => {
  owner = await createAccount(request, baseURL as string, "owner");
  admin = await createAccount(request, baseURL as string, "admin");
  manager = await createAccount(request, baseURL as string, "manager");
  probe = await addUnprocessableMediaJob({
    redisUrl: redisUrl(),
    jobId,
    marker: "e2e-continut-ascuns",
  });
  await expect.poll(probe.state, { timeout: 30_000 }).toEqual({ state: "failed", attempts: 1 });
});

test.afterAll(async () => {
  await probe?.dispose();
});

async function signedIn(
  browser: Browser,
  baseURL: string,
  account: Account,
  path: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await login(page, account, path);
  return { context, page };
}

const sidebar = (page: Page) => page.getByRole("navigation", { name: "Navigare principală" });

test("Manager: nici jurnal, nici cozi (meniu și adresă directă)", async ({ browser, baseURL }) => {
  const { context, page } = await signedIn(browser, baseURL as string, manager, "/admin");
  await expect(page.locator(`a[href="${JOURNAL}"]`)).toHaveCount(0);
  await expect(page.locator(`a[href="${QUEUES}"]`)).toHaveCount(0);
  for (const path of [JOURNAL, `${JOURNAL}/orice`, QUEUES]) {
    await page.goto(path);
    await page.waitForURL((url) => url.pathname === "/admin/acces-interzis");
  }
  await context.close();
});

test("Owner: panoul arată jobul eșuat fără conținut și îl reia o singură dată", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await signedIn(browser, baseURL as string, owner, QUEUES);
  const csp = await watchCsp(context);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Cozi de lucru" })).toBeVisible();
  await expect(sidebar(page).locator(`a[href="${QUEUES}"]`)).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator("[data-queue]")).toHaveCount(7);

  const media = page.locator('[data-queue="media"]');
  const failed = media.locator(`[data-failed-job="${jobId}"]`);
  await expect(failed).toContainText("UNEXPECTED");
  const html = await page.content();
  expect(html).not.toContain("e2e-continut-ascuns");
  expect(html).not.toContain("PrismaClient");

  // cozile nesigure nu au buton și spun de ce
  for (const key of ["emails", "invoices", "payment-events", "product-import", "nir-import"]) {
    const section = page.locator(`[data-queue="${key}"]`);
    await expect(section).toContainText("Fără reîncercare de aici");
    await expect(section.getByRole("button")).toHaveCount(0);
  }

  await failed.getByRole("button", { name: `Reîncearcă lucrarea ${jobId}` }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(jobId);
  await dialog.getByRole("button", { name: "Reîncearcă acum" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status")).toContainText("pusă din nou în așteptare");
  // lucrătorul o rulează încă o dată (și eșuează iar): două încercări în total, nu mai multe
  await expect.poll(probe.state, { timeout: 30_000 }).toEqual({ state: "failed", attempts: 2 });
  await page.getByRole("button", { name: "Reîncarcă" }).click();
  await expect(failed.locator("td").nth(2)).toHaveText(/2$/);
  expect(csp.violations).toEqual([]);
  await context.close();
});

test("Admin: vede jurnalul, filtrează și deschide un rând; la cozi nu are acces", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await signedIn(browser, baseURL as string, admin, JOURNAL);
  const csp = await watchCsp(context);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Jurnal de audit" })).toBeVisible();
  await expect(sidebar(page).locator(`a[href="${QUEUES}"]`)).toHaveCount(0);

  // reîncercarea făcută de Owner, filtrată după cine și rezultat
  const filters = page.locator("[data-audit-filters]");
  await filters.locator('input[name="cine"]').fill(owner.email);
  await filters.locator('input[name="actiune"]').fill("queue.");
  await filters.locator('select[name="rezultat"]').selectOption("success");
  await filters.getByRole("button", { name: "Caută" }).click();
  await page.waitForURL((url) => url.searchParams.get("cine") === owner.email);
  const rows = page.locator("[data-audit-row]");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(`media:${jobId}`);

  await rows.first().getByRole("link").first().click();
  await page.waitForURL((url) => url.pathname.startsWith(`${JOURNAL}/`));
  await expect(page.locator('[data-audit-field="jobId"]')).toContainText(jobId);

  await page.goto(QUEUES);
  await page.waitForURL((url) => url.pathname === "/admin/acces-interzis");
  expect(csp.violations).toEqual([]);
  await context.close();
});
