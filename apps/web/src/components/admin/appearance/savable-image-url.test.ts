import { describe, expect, it } from "vitest";
import { savableImageUrl } from "./savable-image-url";

describe("adresa imaginii încărcate din «Aspect»", () => {
  it("pe un magazin fără https, fișierul propriu se salvează ca adresă locală", () => {
    expect(savableImageUrl("http://localhost:3000/media/a/b.png", "http://localhost:3000")).toBe(
      "/media/a/b.png",
    );
  });

  it("restul adreselor rămân cum vin (cele https sunt folosite și în email)", () => {
    for (const url of [
      "https://magazin.test/media/a.png",
      "http://altundeva.test/a.png",
      "/a.png",
    ]) {
      expect(savableImageUrl(url, "http://localhost:3000")).toBe(url);
    }
    expect(savableImageUrl("https://magazin.test/a.png", "https://magazin.test")).toBe(
      "https://magazin.test/a.png",
    );
  });
});
