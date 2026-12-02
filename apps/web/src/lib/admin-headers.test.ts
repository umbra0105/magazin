import { describe, expect, it } from "vitest";
import { adminPrivateHeaders } from "./admin-headers";

/**
 * Antetele zonei de admin (inclusiv previzualizarea ciornei, de la `/admin/previzualizare/…`): niciodată în cache comun,
 * niciodată indexate. `next.config.ts` le ia de aici.
 */
describe("antetele zonei de admin", () => {
  const rules = adminPrivateHeaders();
  const headersOf = (source: string) =>
    Object.fromEntries(
      (rules.find((rule) => rule.source === source)?.headers ?? []).map((h) => [h.key, h.value]),
    );

  it("acoperă /admin, tot ce e sub el (deci previzualizarea) și API-ul de admin", () => {
    expect(rules.map((rule) => rule.source)).toEqual([
      "/admin",
      "/admin/:path*",
      "/api/admin/:path*",
    ]);
  });

  it.each(["/admin", "/admin/:path*", "/api/admin/:path*"])("%s: no-store și noindex", (source) => {
    const headers = headersOf(source);
    expect(headers["Cache-Control"]).toBe("no-store, max-age=0");
    expect(headers["X-Robots-Tag"]).toBe("noindex, nofollow, noarchive");
  });
});
