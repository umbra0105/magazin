import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadEnv } from "@ecom/config";
import { ValidationError, getLogger } from "@ecom/shared";

/**
 * POST /api/contact (Faza 16c): aceeași origine, corp mic, răspuns IDENTIC pentru acceptat, spam și capcană, fără nimic din
 * mesaj în răspuns sau în loguri. Regulile anti-spam sunt în serviciu (testate pe Postgres real).
 */
const submit = vi.fn();
vi.mock("@/lib/contact", () => ({ getContactService: () => ({ submit }) }));
vi.mock("@/lib/services", () => ({
  getSettings: () => ({ getGroup: async () => ({ trustedProxyHops: 1 }) }),
}));

const { POST } = await import("./route");
const origin = () => new URL(loadEnv().APP_URL).origin;
const body = {
  name: "Nume-santinelă",
  email: "santinela@exemplu.test",
  message: "text-santinelă",
  consent: true,
};

const send = (payload: unknown, headers: Record<string, string> = { origin: origin() }) =>
  POST(
    new Request("http://localhost/api/contact", {
      method: "POST",
      headers: { "x-forwarded-for": "203.0.113.5", ...headers },
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    }),
  );

describe("POST /api/contact", () => {
  beforeEach(() => {
    submit.mockReset().mockResolvedValue({ outcome: "accepted" });
  });

  it("dă serviciului corpul și adresa IP de încredere", async () => {
    await send(body);
    expect(submit).toHaveBeenCalledWith(body, { ip: "203.0.113.5" });
  });

  it("acceptat, spam și capcană: exact același răspuns, fără nimic din mesaj, necache-uit", async () => {
    const answers: string[] = [];
    for (const outcome of ["accepted", "spam", "trap"]) {
      submit.mockResolvedValue({ outcome });
      const response = await send(body);
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      answers.push(await response.text());
    }
    expect(new Set(answers)).toEqual(new Set(['{"status":"received"}']));
  });

  it("fără origine sau din altă origine: 403, serviciul nu e chemat", async () => {
    expect((await send(body, {})).status).toBe(403);
    expect((await send(body, { origin: "https://rau.example" })).status).toBe(403);
    expect(submit).not.toHaveBeenCalled();
  });

  it("corp prea mare 413, corp care nu e JSON 400", async () => {
    expect((await send({ ...body, message: "x".repeat(40_000) })).status).toBe(413);
    expect((await send("nu e json")).status).toBe(400);
    expect(submit).not.toHaveBeenCalled();
  });

  it("limita: 429 cu Retry-After; date greșite: 400 doar cu numele câmpurilor, fără textele nucleului", async () => {
    submit.mockResolvedValue({ outcome: "limited", retryAfterSeconds: 90 });
    const limited = await send(body);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("90");
    submit.mockRejectedValue(
      new ValidationError("Date invalide.", { fields: { email: "Rău.", name: "Lipsă." } }),
    );
    const invalid = await send(body);
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ code: "VALIDATION", fields: ["email", "name"] });
  });

  it("o defecțiune: 500 fără detalii, iar logul nu primește eroarea bazei (poate purta datele)", async () => {
    const spy = vi.spyOn(getLogger(), "error");
    submit.mockRejectedValue(
      Object.assign(new Error("Failing row contains (santinela@exemplu.test, text-santinelă)"), {
        code: "23514",
      }),
    );
    const response = await send(body);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ code: "INTERNAL" });
    // doar codul și numele erorii: nici obiectul ei, nici mesajul
    expect(spy.mock.calls).toEqual([[{ name: "Error", code: "23514" }, expect.any(String)]]);
    spy.mockRestore();
  });
});
