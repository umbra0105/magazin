import type * as ConfigModule from "@ecom/config";
import type * as CoreModule from "@ecom/core";
import type * as DbModule from "@ecom/db";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMessages } from "@/messages";
import UnsubscribeReviewsPage from "./page";

const core = vi.hoisted(() => ({ apply: vi.fn(), verify: vi.fn() }));
vi.mock("@ecom/core", async (original) => ({
  ...(await original<typeof CoreModule>()),
  applyUnsubscribe: core.apply,
  verifyUnsubscribeToken: core.verify,
}));
vi.mock("@ecom/config", async (original) => ({
  ...(await original<typeof ConfigModule>()),
  loadEnv: () => ({ APP_KEY: "cheie-de-proba" }),
}));
vi.mock("@ecom/db", async (original) => ({
  ...(await original<typeof DbModule>()),
  getDb: () => ({}),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

const m = getMessages().reviews.unsubscribe;

const render = async (query: Record<string, string> = {}) => {
  const page = (await UnsubscribeReviewsPage({
    params: Promise.resolve({ token: "jeton" }),
    searchParams: Promise.resolve(query),
  })) as ReactElement;
  return renderToStaticMarkup(createElement(() => page));
};

describe("dezabonarea de la cererile de recenzie", () => {
  beforeEach(() => {
    core.apply.mockReset().mockResolvedValue("done");
    core.verify.mockReset().mockReturnValue({ ok: true, requestId: "r1" });
  });

  it("deschiderea linkului arată butonul și NU dezabonează", async () => {
    const html = await render();
    expect(core.apply).not.toHaveBeenCalled();
    expect(html).toContain('data-review-unsubscribe="ready"');
    expect(html).toMatch(new RegExp(`<button[^>]*type="submit"[^>]*>${m.button}</button>`));
    expect(html).toContain('value="jeton"');
  });

  it("un jeton cu semnătură greșită arată direct că linkul nu e valid", async () => {
    core.verify.mockReturnValue({ ok: false, reason: "invalid" });
    const html = await render({ s: "gata" });
    expect(html).toContain('data-review-unsubscribe="invalid"');
    expect(html).not.toContain("<button");
    expect(core.apply).not.toHaveBeenCalled();
  });

  it("după apăsare pagina confirmă, fără să mai aplice ceva la încărcare", async () => {
    const html = await render({ s: "gata" });
    expect(html).toContain('data-review-unsubscribe="done"');
    expect(html).toContain(m.done);
    expect(core.apply).not.toHaveBeenCalled();
  });
});
