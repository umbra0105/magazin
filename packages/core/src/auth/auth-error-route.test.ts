import { z } from "zod";
import { describe, expect, it } from "vitest";
import { settingGroups } from "../settings/registry";
import { createAuth } from "./auth";

/**
 * Pagina de eroare a Better Auth afișează text din adresă pe originea magazinului (Blocul C, C-20): e dezactivată. Ruta nu
 * atinge baza de date, deci aici nu e nevoie de ea.
 */
const settings = z.object(settingGroups.auth).parse({});

function authFor(isProduction: boolean) {
  return createAuth({
    db: {} as never,
    secondaryStorage: {} as never,
    appUrl: "http://localhost:3000",
    secret: "o-cheie-de-test-suficient-de-lunga-pentru-better-auth",
    isProduction,
    settings,
    guard: {} as never,
  });
}

describe("GET /api/auth/error", () => {
  it.each([false, true])(
    "nu există (404) și nu întoarce textul din cerere (producție: %s)",
    async (isProduction) => {
      const response = await authFor(isProduction).handler(
        new Request(
          "http://localhost:3000/api/auth/error?error=COD&error_description=TEXT-DE-LA-ATACATOR",
        ),
      );
      expect(response.status).toBe(404);
      expect(response.headers.get("location")).toBeNull();
      expect(await response.text()).not.toContain("TEXT-DE-LA-ATACATOR");
    },
  );

  it("bara de la final nu o readuce", async () => {
    const response = await authFor(false).handler(
      new Request("http://localhost:3000/api/auth/error/?error_description=TEXT-DE-LA-ATACATOR"),
    );
    expect(response.status).toBe(404);
  });
});
