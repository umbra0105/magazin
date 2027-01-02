import { describe, expect, test } from "vitest";

import { buildReport } from "../../scripts/proba-vps/report";

const report = (detail: string[], orders: string[] = []) =>
  buildReport({
    server: "https://magazin.exemplu.ro",
    tag: "PROBA-0000-000000",
    startedAt: new Date(),
    result: {
      stopped: [],
      outcomes: [{ id: "cos", title: "Coșul", status: "picat", detail, screenshot: null }],
    },
    steps: [],
    notes: [],
    orders,
  });

describe("raportul probei", () => {
  test("mesajul pe înțeles rămâne la vedere, iar textul tehnic stă pliat", () => {
    const html = report(['Coșul nu arată produsul\nexpect(locator).toBeVisible() <"x">']);
    const folded = html.indexOf("<summary>Detalii tehnice</summary>");
    expect(html.indexOf("Coșul nu arată produsul")).toBeLessThan(folded);
    expect(html.indexOf("expect(locator)")).toBeGreaterThan(folded);
    expect(html).toContain("&lt;&quot;x&quot;&gt;");
  });

  test("o eroare doar tehnică primește o propoziție în română", () => {
    const html = report(["page.goto: net::ERR_ABORTED"]);
    const folded = html.indexOf("<summary>Detalii tehnice</summary>");
    expect(html.indexOf("Un pas nu a decurs cum trebuia")).toBeGreaterThan(-1);
    expect(html.indexOf("ERR_ABORTED")).toBeGreaterThan(folded);
  });

  test("o constatare simplă, fără text tehnic, nu primește secțiune pliată", () => {
    expect(report(["Legătură ruptă: /x (cod 404)"])).not.toContain("Detalii tehnice");
  });

  test("numerele comenzilor făcute de probă sunt în raport", () => {
    expect(report([], ["000007", "000008"])).toContain(
      "Comenzile făcute de probă: 000007, 000008.",
    );
    expect(report([])).not.toContain("Comenzile făcute de probă");
  });
});
