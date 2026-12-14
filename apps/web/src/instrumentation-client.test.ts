import { describe, expect, it } from "vitest";
import { z } from "zod";

describe("pornirea din browser: Zod fără compilare la rulare", () => {
  it("pune `jitless` în configurația folosită de Zod-ul instalat (altfel politica de conținut raportează `eval`)", async () => {
    await import("./instrumentation-client");
    expect(z.config().jitless).toBe(true);
    // o schemă validează în continuare la fel
    expect(z.object({ a: z.string() }).safeParse({ a: "x" }).success).toBe(true);
  });
});
