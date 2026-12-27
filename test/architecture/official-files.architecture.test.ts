import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getStoreMessages } from "../../apps/web/src/messages/store";

/**
 * Fișierele oficiale cerute de lege (pictograma SAL a ANPC, notificarea UE despre garanția legală) se afișează nemodificate:
 * amprenta lor e cea de la descărcare (vezi `legal-assets/SURSE.md`). Un fișier nou al autorității înseamnă o descărcare nouă,
 * cu sursă și dată, nu o editare.
 */
const assets = "../../apps/web/src/components/storefront/legal-assets/";
const sha256 = (name: string) =>
  createHash("sha256")
    .update(readFileSync(fileURLToPath(new URL(assets + name, import.meta.url))))
    .digest("hex");

describe("textul notificării pentru cititoare de ecran", () => {
  it("este cel din fișierul oficial, frază cu frază", () => {
    const squeeze = (text: string) => text.replace(/\s+/g, " ").trim();
    const svg = readFileSync(
      fileURLToPath(new URL(assets + "garantie-legala-ro.svg", import.meta.url)),
      "utf8",
    );
    const official = squeeze(
      [...svg.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)]
        .map((match) => (match[1] ?? "").replace(/<\/tspan> <tspan>/g, " ").replace(/<[^>]+>/g, ""))
        .join(" "),
    );
    const ours = getStoreMessages().storefront.guarantee.text.flat();
    expect(ours.length).toBeGreaterThan(10);
    for (const sentence of ours) expect(official).toContain(sentence);
  });
});

describe("fișierele oficiale din vitrină", () => {
  it.each([
    ["anpc-sal.png", "22c8a45600aecb9db935d536691766a99b71f4ceb5153ce34681d8788c15d5ed"],
    ["garantie-legala-ro.svg", "f5b15e528851045460ee52070ef7ca5a4139173237568fd64c6b4526cd81bb43"],
  ])("%s este exact cel descărcat de la autoritate", (name, digest) => {
    expect(sha256(name)).toBe(digest);
    expect(
      readFileSync(fileURLToPath(new URL(assets + "SURSE.md", import.meta.url)), "utf8"),
    ).toContain(digest);
  });
});
