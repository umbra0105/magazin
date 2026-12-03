import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { getMediaUsageRegistry } from "./media";

afterAll(async () => {
  await getDb().$disconnect();
});

describe("aplicația: registrul de utilizare media", () => {
  it("getMediaUsageRegistry() conține providerul produselor (ștergerea din bibliotecă îl consultă)", () => {
    expect(getMediaUsageRegistry().names).toContain("product-media");
  });

  it("conține providerul paginilor de conținut (Faza 16a): un fișier folosit într-o pagină nu se poate șterge", () => {
    expect(getMediaUsageRegistry().names).toContain("page-media");
  });

  it("conține providerul blogului (Faza 16c)", () => {
    expect(getMediaUsageRegistry().names).toContain("blog-media");
  });

  it("conține providerul bannerelor (Faza 16c)", () => {
    expect(getMediaUsageRegistry().names).toContain("banner-media");
  });

  it("conține providerul blocurilor salvate (Faza 16b)", () => {
    expect(getMediaUsageRegistry().names).toContain("block-preset-media");
  });

  it("e același obiect la fiecare apel (un singur registru per proces)", () => {
    expect(getMediaUsageRegistry()).toBe(getMediaUsageRegistry());
  });
});
