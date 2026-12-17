import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  InstallClosedError,
  InstallSessionError,
  InstallStepError,
  RateLimitedError,
  type InstallWizard,
} from "@ecom/core";
import { handleInstallRequest, INSTALL_COOKIE, type InstallHandlerDeps } from "./install-handler";

const logged: unknown[] = [];
vi.mock("@ecom/shared", async (importOriginal) => {
  const real = await importOriginal<typeof Shared>();
  const record = (...args: unknown[]) => void logged.push(args);
  return { ...real, getLogger: () => ({ error: record, warn: record, info: record }) };
});
import type * as Shared from "@ecom/shared";

const APP = "http://localhost:3100";
const CODE = "cod-de-instalare-de-proba-0123456789";
const PASSWORD = randomBytes(12).toString("base64url");

function deps(wizard: Partial<InstallWizard> = {}): InstallHandlerDeps {
  return {
    wizard: {
      assertOpen: async () => undefined,
      renewSession: async () => "nou.token",
      enterCode: async (given: string) =>
        given === CODE ? { ok: true, token: "1.2.semnat" } : { ok: false },
      confirmRequirements: async () => ({ ok: true }),
      saveStore: async () => ({ ok: true }),
      finalize: async () => ({ ok: true }),
      assertStep: async () => undefined,
      uploadImage: async () => ({ url: "/media/x.png" }),
      runStep: async () => ({ ok: true }),
      ...wizard,
    } as unknown as InstallWizard,
    appUrl: APP,
    clientIp: async () => "203.0.113.9",
    smtp: {
      save: async () => ({ ok: true }),
      testConnection: async () => ({ ok: true }),
      sendTest: async () => ({ ok: true, to: "a@b.test" }),
    },
  };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${APP}/api/install/x`, {
    method: "POST",
    headers: { origin: APP, "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const call = (action: string, request: Request, d = deps()) =>
  handleInstallRequest(request, action, d);

beforeEach(() => {
  logged.length = 0;
});

describe("POST /api/install/*", () => {
  it("instalare încheiată: 404 gol pentru orice acțiune, înaintea oricărei alte verificări", async () => {
    const closed = deps({
      assertOpen: async () => {
        throw new InstallClosedError();
      },
    });
    for (const action of ["code", "store", "finalize", "upload", "nu-exista"]) {
      const response = await call(action, post({}, { origin: "https://rau.test" }), closed);
      expect(response.status, action).toBe(404);
      expect(await response.text()).toBe("");
    }
  });

  it("altă origine sau fără origine: 403, fără să cheme asistentul", async () => {
    const saveStore = vi.fn();
    const d = deps({ saveStore });
    expect((await call("store", post({}, { origin: "https://rau.test" }), d)).status).toBe(403);
    const none = new Request(`${APP}/api/install/store`, { method: "POST", body: "{}" });
    expect((await call("store", none, d)).status).toBe(403);
    expect(saveStore).not.toHaveBeenCalled();
  });

  it("codul corect dă cookie HttpOnly, SameSite=Strict, scurt; Secure doar pe https", async () => {
    const response = await call("code", post({ code: CODE }));
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${INSTALL_COOKIE}=1.2.semnat`);
    for (const part of ["HttpOnly", "SameSite=strict", "Path=/", "Max-Age=1800"]) {
      expect(cookie.toLowerCase()).toContain(part.toLowerCase());
    }
    expect(cookie).not.toContain("Secure");
    expect(cookie).not.toContain(CODE);
    expect(await response.text()).not.toContain(CODE);

    const https = { ...deps(), appUrl: "https://magazin.test" };
    const secure = await handleInstallRequest(
      post({ code: CODE }, { origin: "https://magazin.test" }),
      "code",
      https,
    );
    expect(secure.headers.get("set-cookie")).toContain("Secure");
  });

  it("codul greșit: fără cookie, fără să îl repete", async () => {
    const response = await call("code", post({ code: "gresit-gresit" }));
    expect(response.headers.get("set-cookie")).toBeNull();
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ ok: false, errors: { code: "code" } });
    expect(text).not.toContain("gresit-gresit");
  });

  it("nimic despre cod nu ajunge în jurnal, nici la cod corect, nici la cod greșit", async () => {
    await call("code", post({ code: CODE }));
    await call("code", post({ code: `${CODE}-gresit` }));
    expect(JSON.stringify(logged)).not.toContain(CODE);
  });

  it("un pas reușit prelungește sesiunea; finalizarea o șterge", async () => {
    const step = await call("store", post({}, { cookie: `${INSTALL_COOKIE}=vechi` }));
    expect(step.headers.get("set-cookie")).toContain(`${INSTALL_COOKIE}=nou.token`);
    const done = await call("finalize", post({}, { cookie: `${INSTALL_COOKIE}=vechi` }));
    expect(done.headers.get("set-cookie")).toContain(`${INSTALL_COOKIE}=;`);
    expect(done.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("tokenul se citește doar din cookie-ul asistentului", async () => {
    const saveStore = vi.fn(async () => ({ ok: true as const }));
    await call(
      "store",
      post({}, { cookie: `alt=1; ${INSTALL_COOKIE}=tok.en; z=2` }),
      deps({ saveStore }),
    );
    expect(saveStore).toHaveBeenCalledWith("tok.en", {});
  });

  it.each([
    [new InstallSessionError(), 401],
    [new InstallStepError(), 409],
    [new RateLimitedError(60), 429],
  ])("eroarea %s devine status fără detalii", async (error, status) => {
    const response = await call(
      "store",
      post({}),
      deps({
        saveStore: async () => {
          throw error;
        },
      }),
    );
    expect(response.status).toBe(status);
    if (status === 429) expect(response.headers.get("retry-after")).toBe("60");
  });

  it("o eroare neașteptată: 500 general; jurnalul nu primește corpul, mesajul sau parola", async () => {
    const response = await call(
      "finalize",
      post({ password: PASSWORD }),
      deps({
        finalize: async () => {
          throw new Error(`baza a refuzat parola ${PASSWORD} și codul ${CODE}`);
        },
      }),
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "failed" });
    expect(logged.length).toBeGreaterThan(0);
    const text = JSON.stringify(logged);
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain(CODE);
  });

  it("corp care nu e JSON, prea mare sau acțiune necunoscută", async () => {
    expect((await call("store", post("nu-e-json"))).status).toBe(400);
    expect((await call("store", post("x".repeat(70_000)))).status).toBe(413);
    expect((await call("nu-exista", post({}))).status).toBe(404);
  });

  it("încărcarea verifică pasul ÎNAINTE de a citi corpul", async () => {
    const request = new Request(`${APP}/api/install/upload`, {
      method: "POST",
      headers: { origin: APP, "x-file-name": "sigl%C4%83.png" },
      body: "png",
    });
    const uploadImage = vi.fn(async () => ({ url: "/media/x.png" }));
    const response = await call("upload", request, deps({ uploadImage }));
    expect(await response.json()).toEqual({ ok: true, url: "/media/x.png" });
    expect(uploadImage).toHaveBeenCalledWith(undefined, Buffer.from("png"), "siglă.png");

    const denied = new Request(`${APP}/api/install/upload`, {
      method: "POST",
      headers: { origin: APP },
      body: "png",
    });
    const read = vi.spyOn(denied, "arrayBuffer");
    await call(
      "upload",
      denied,
      deps({
        assertStep: async () => {
          throw new InstallSessionError();
        },
      }),
    );
    expect(denied.bodyUsed).toBe(false);
    expect(read).not.toHaveBeenCalled();
  });
});
