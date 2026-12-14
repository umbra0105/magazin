import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  publishE2eStorefrontProduct,
  removeE2eCatalogRefs,
  removeE2eProducts,
} from "../packages/core/test/e2e-support";
import { createAccount, login } from "./support/card-flow";
import { currentDocument, directive, watchCsp } from "./support/csp";
import { solidPng } from "./support/png";
import { s3E2eEnv } from "./support/s3";

/**
 * Politica de conținut cu storage S3 (Faza 18a): imaginile vin de pe altă origine (`S3_PUBLIC_URL`), care trebuie să intre
 * în `img-src` din configurație, pe o pagină strictă (categorie) și pe una din cache (produs). Proiectul `chromium-s3`.
 */
const tag = randomBytes(3).toString("hex");
const s3 = s3E2eEnv();

test.describe.configure({ mode: "serial", timeout: 300_000 });

test.afterAll(async () => {
  await removeE2eProducts();
  await removeE2eCatalogRefs();
});

test("imaginile din bucket se încarcă sub politica de conținut, fără încălcări", async ({
  context,
  page,
  request,
  baseURL,
}) => {
  const watch = await watchCsp(context);
  const origin = new URL(s3.publicUrl).origin;
  const owner = await createAccount(request, baseURL as string, "owner");
  await login(page, owner, "/admin/media");

  const name = `csp-s3-${tag}.png`;
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: "image/png", buffer: solidPng(640, 360, [30, 140, 200]) });
  await expect(page.getByText("1 din 1 încărcate")).toBeVisible({ timeout: 60_000 });
  await page.goto(`/admin/media?q=csp-s3-${tag}`);
  const card = page.locator("[data-media-card]");
  await expect(card.getByText("Gata", { exact: true })).toBeVisible({ timeout: 90_000 });
  await expect
    .poll(() => card.locator("img").evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);

  const published = await publishE2eStorefrontProduct(name, tag);
  for (const [path, selector] of [
    [`/categorie/${published.categoryPath}`, "main article img"],
    [`/produs/${published.productSlug}`, "[data-gallery-main] img"],
  ] as const) {
    await page.goto(path);
    expect(directive(currentDocument(watch).csp, "img-src"), path).toContain(origin);
    const image = page.locator(selector).first();
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() => image.evaluate((img) => (img as HTMLImageElement).naturalWidth), {
        timeout: 30_000,
      })
      .toBeGreaterThan(0);
    expect(await image.evaluate((img) => (img as HTMLImageElement).currentSrc)).toContain(origin);
  }
  expect(watch.violations).toEqual([]);
});
