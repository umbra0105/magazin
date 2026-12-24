import { describe, expect, it, vi } from "vitest";
import { IntegrationError, isIntegrationError, ValidationError } from "./errors";
import { isWebhookRejected, WebhookRejectedError } from "./payment-provider";

/** A doua copie a modulelor, cum apare în build-ul de producție: aceeași sursă, alte clase. */
async function otherCopy() {
  vi.resetModules();
  const errors = await import("./errors");
  const payments = await import("./payment-provider");
  return { ...errors, WebhookRejectedError: payments.WebhookRejectedError };
}

describe("erorile aruncate de altă copie a claselor", () => {
  it("o eroare de furnizor se recunoaște, deși instanceof dă fals", async () => {
    const copy = await otherCopy();
    const error = new copy.IntegrationError("DELIVERY_REFUSED", "x");
    expect(error instanceof IntegrationError).toBe(false);
    expect(isIntegrationError(error)).toBe(true);
    expect(isIntegrationError(new IntegrationError("DELIVERY_REFUSED", "x"))).toBe(true);
  });

  it("alte erori nu trec drept erori de furnizor", () => {
    for (const other of [
      new ValidationError("x"),
      new Error("x"),
      Object.assign(new Error("x"), { code: "ECONNRESET", integration: true }),
      { code: "DELIVERY_REFUSED", integration: true },
      null,
    ]) {
      expect(isIntegrationError(other)).toBe(false);
    }
  });

  it("o notificare respinsă se recunoaște, cu motivul ei", async () => {
    const copy = await otherCopy();
    const error = new copy.WebhookRejectedError("signature_invalid");
    expect(error instanceof WebhookRejectedError).toBe(false);
    expect(isWebhookRejected(error)).toBe(true);
    expect(isWebhookRejected(new Error("x"))).toBe(false);
    expect(isWebhookRejected(Object.assign(new Error("x"), { reason: "altceva" }))).toBe(false);
  });
});
