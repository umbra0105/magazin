/**
 * Comutatorul tarifelor DEMO de livrare (mini-faza `reparatii-proba`) e doar pentru dezvoltare și teste: nimic din ce ajunge
 * pe server (Compose de producție, exemplul de `.env`, imaginea, scripturile pachetului) nu îl pomenește.
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { read, root } from "../support/repo-files";

const SHIPPED = [
  "Dockerfile",
  "docker/docker-compose.prod.yml",
  "docker/env.production.example",
  "docker/Caddyfile",
  "scripts/package/build-package.mjs",
  ...readdirSync(join(root, "scripts"))
    .filter((name) => name.endsWith(".sh"))
    .map((name) => `scripts/${name}`),
  ...readdirSync(join(root, "scripts", "lib")).map((name) => `scripts/lib/${name}`),
];

describe("comutatorul tarifelor DEMO de livrare", () => {
  it.each(SHIPPED)("%s nu îl pornește și nu îl pomenește", (file) => {
    expect(read(file)).not.toMatch(/ECOM_DEMO_SHIPPING|E2E_HARNESS|ECOM_DEMO_PAYMENTS/);
  });

  it("suita E2E îl pornește explicit (altfel fluxurile de cumpărare n-au tarife)", () => {
    expect(read("playwright.config.ts")).toMatch(/ECOM_DEMO_SHIPPING: "1"/);
  });
});
