import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  createE2eRole,
  promoteE2eUser,
  readE2eStockLevels,
  removeE2eStock,
  removeE2eStockShared,
  restoreE2eOblioStock,
  seedE2eStock,
  acceptedTerms,
} from "../packages/core/test/e2e-support";
import { uniqueClientIp } from "./support/client-ip";
import { expectResponseOk } from "./support/diagnostics";

/**
 * Mini-faza Oblio, în browser: ecranul «Stoc din Oblio» cu stocul DEMO (niciun apel la Oblio). Citirea rescrie cantitățile
 * tuturor produselor gestionate, deci fișierul rulează izolat și pune stocul la loc la final.
 */
interface Account {
  email: string;
  password: string;
}

const PATH = "/admin/produse/stoc/sincronizare";
const tag = randomBytes(3).toString("hex");
let levels: Awaited<ReturnType<typeof readE2eStockLevels>> = [];

async function createAccount(
  request: APIRequestContext,
  baseURL: string,
  roleKey: string,
): Promise<Account> {
  const email = `e2e-${randomBytes(5).toString("hex")}@example.test`;
  const password = randomBytes(18).toString("base64url");
  const response = await request.post(`${baseURL}/api/auth/sign-up/email`, {
    headers: { origin: baseURL, "x-forwarded-for": uniqueClientIp() },
    data: { ...(await acceptedTerms()), name: "Cont E2E", email, password },
  });
  await expectResponseOk(response, "înregistrarea contului de test");
  await promoteE2eUser(email, roleKey);
  return { email, password };
}

async function login(page: Page, account: Account, next: string) {
  await page.goto(`/autentificare?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Parolă", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Intră în cont" }).click();
  await page.waitForURL((url) => url.pathname !== "/autentificare");
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test.describe.configure({ mode: "serial", timeout: 150_000 });

test.beforeAll(async () => {
  await seedE2eStock(tag, [
    { title: `Sincronizare A E2E ${tag}`, variants: [{ sku: "SA", physical: "3" }] },
    { title: `Sincronizare B E2E ${tag}`, variants: [{ sku: "SB", physical: "4" }] },
  ]);
  levels = await readE2eStockLevels();
});

test.afterAll(async () => {
  await restoreE2eOblioStock(levels);
  await removeE2eStock({ tag });
  await removeE2eStockShared();
});

test("stocul DEMO: citire manuală, produs fără stoc, Oblio care nu răspunde, apoi oprire", async ({
  page,
  request,
  baseURL,
}) => {
  const account = await createAccount(request, baseURL as string, "manager");
  await login(page, account, PATH);
  await expect(page.getByRole("heading", { level: 1, name: "Stoc din Oblio" })).toBeVisible();

  await button(page, "Pornește stocul DEMO").click();
  await expect(page.locator("[data-oblio-demo-banner]")).toBeVisible();

  await page.locator("[data-oblio-sync]").click();
  await expect(page.locator("[data-oblio-success]")).toContainText("(DEMO, stoc inventat)");
  // un produs rămâne intenționat fără stoc: apare în listă, cu motivul
  await expect(page.locator("[data-oblio-missing]")).toContainText("Codul nu există în Oblio");
  await expect(page.locator("[data-oblio-history]")).toContainText("DEMO (stoc inventat)");

  await button(page, "Imită: Oblio nu răspunde").click();
  await expect(page.locator('[data-oblio-demo="fail"]')).toBeVisible();
  await page.locator("[data-oblio-sync]").click();
  await expect(page.locator("[data-oblio-error]")).toContainText("cădere simulată DEMO");
  await expect(page.locator("[data-oblio-success]")).toContainText("(DEMO, stoc inventat)");

  await button(page, "Imită: au trecut orele fără citire").click();
  await expect(
    page.locator("[data-oblio-demo] [role=status]").filter({ hasText: /alert/i }),
  ).toBeVisible();

  await button(page, "Oprește DEMO").click();
  await expect(page.locator('[data-oblio-demo="off"]')).toBeVisible();
  await expect(page.locator("[data-oblio-demo-banner]")).toHaveCount(0);
});

test("doar inventory.read: vede citirile, fără butoane; anonim: trimis la autentificare", async ({
  page,
  request,
  baseURL,
}) => {
  await page.goto(PATH);
  await expect(page).toHaveURL(/\/autentificare/);

  const roleKey = `e2e-stoc-citire-${tag}`;
  await createE2eRole(roleKey, ["admin.access", "inventory.read"]);
  const account = await createAccount(request, baseURL as string, roleKey);
  await login(page, account, PATH);
  await expect(page.getByRole("heading", { level: 1, name: "Stoc din Oblio" })).toBeVisible();
  await expect(page.locator("[data-oblio-sync]")).toHaveCount(0);
  await expect(page.locator("[data-oblio-demo]")).toHaveCount(0);
  await expect(button(page, "Citește gestiunile din Oblio")).toHaveCount(0);
});
