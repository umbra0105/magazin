import type { LegalKind } from "@ecom/shared";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { legalRoute } from "./legal-page";
import type { PublicLegalPage } from "./legal-public";

/**
 * Paginile legale publice (Faza 16d): cu versiune publicată se arată ea, indexabilă; fără, pagina provizorie «în curs de
 * redactare», neindexată. Ce nu e publicat nu ajunge aici: cititorul public nu întoarce ciorne (testul lui, pe bază reală).
 */
const state = vi.hoisted(() => ({ page: null as unknown }));

vi.mock("./legal-public", () => ({ getPublishedLegalPage: async () => state.page }));
vi.mock("./services", () => ({
  getSettings: () => ({
    getGroup: async () => ({ locale: "ro-RO", timezone: "Europe/Bucharest" }),
  }),
}));
vi.mock("./legal-rich-text", () => ({ renderLegalHtml: async (html: string) => html }));
vi.mock("@ecom/config", () => ({ loadEnv: () => ({ APP_URL: "https://magazin.test" }) }));
vi.mock("@/components/storefront/catalog/breadcrumbs", () => ({ Breadcrumbs: () => null }));
vi.mock("@/components/storefront/json-ld", () => ({ JsonLdScript: () => null }));
vi.mock("@/components/rich-text/rich-text", () => ({
  RichTextView: ({ html }: { html: string }): ReactNode =>
    createElement("div", { "data-rich": html }),
}));

// momentul publicării e o intrare a testului, nu se compară cu ceasul
const published = (change: Partial<PublicLegalPage> = {}): PublicLegalPage => ({
  kind: "terms",
  versionNumber: 3,
  title: "Termenii magazinului",
  contentHtml: "<p>Text publicat.</p>",
  effectiveFrom: "2026-03-14T22:30:00.000Z",
  ...change,
});

const render = async (kind: LegalKind) => renderToStaticMarkup(await legalRoute(kind).Page());

describe("pagina legală publică", () => {
  beforeEach(() => {
    state.page = null;
  });

  it("fără publicare: pagina provizorie, neindexată, cu un singur h1", async () => {
    const metadata = await legalRoute("terms").generateMetadata();
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.title).toBe("Termeni și condiții");
    expect(metadata.alternates).toBeUndefined();
    const html = await render("terms");
    expect(html).toContain("În curs de redactare");
    expect(html).toContain('href="/checkout"');
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it("paginile noi fără publicare trimit la pagina de start, nu la finalizarea comenzii", async () => {
    const html = await render("anpc");
    expect(html).toContain("În curs de redactare");
    expect(html).toContain('href="/"');
    expect(html).not.toContain('href="/checkout"');
  });

  it("publicată: titlul ei, adresa canonică, indexabilă, cu versiunea și data în ora magazinului", async () => {
    state.page = published();
    const metadata = await legalRoute("terms").generateMetadata();
    expect(metadata.title).toBe("Termenii magazinului");
    expect(metadata.alternates).toEqual({ canonical: "/termeni-si-conditii" });
    expect(metadata.robots).toBeUndefined();
    const html = await render("terms");
    // 22:30 UTC pe 14 martie este deja 15 martie în România
    expect(html).toContain("Versiunea 3, în vigoare din 15 martie 2026");
    expect(html).toContain("Text publicat.");
    expect(html).not.toContain("În curs de redactare");
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it("returul publicat cu formularul de retragere îl arată ca secțiune separată, cu «Imprimă»", async () => {
    state.page = published({
      kind: "returns",
      contentHtml: "<p>Reguli.</p><h2>Formular de retragere</h2><p>Către magazin</p>",
    });
    const html = await render("returns");
    expect(html).toContain("data-withdrawal-form");
    expect(html).toContain("Imprimă");
    state.page = published({ kind: "returns", contentHtml: "<p>Doar reguli.</p>" });
    const without = await render("returns");
    expect(without).not.toContain("data-withdrawal-form");
    expect(without).not.toContain("Imprimă");
  });
});
