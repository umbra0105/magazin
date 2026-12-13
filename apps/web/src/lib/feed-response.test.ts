import { describe, expect, it, vi } from "vitest";
import { feedResponse } from "./feed-response";

/** Răspunsul rutei `/feed/google.xml` (Faza 17d): 404 cu flag oprit, fără să construiască feed-ul; altfel XML, fără cookie-uri. */
describe("feedResponse", () => {
  it("cu flag-ul oprit: 404 fără corp, iar feed-ul nici nu se construiește", async () => {
    const getXml = vi.fn(async () => "<rss/>");
    const response = await feedResponse({ enabled: async () => false, getXml });
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
    expect(getXml).not.toHaveBeenCalled();
  });

  it("cu flag-ul pornit: 200, XML, fără cache în fața aplicației și fără Set-Cookie", async () => {
    const response = await feedResponse({
      enabled: async () => true,
      getXml: async () => "<rss/>",
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-cache");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await response.text()).toBe("<rss/>");
  });
});
