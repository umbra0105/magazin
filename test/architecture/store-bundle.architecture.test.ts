import { describe, expect, it } from "vitest";
import { clientModules } from "../support/client-graph";

/**
 * Textele de administrare nu ajung în JavaScript-ul vitrinei: se urmăresc importurile de la paginile publice și se verifică
 * fiecare modul care intră în pachetul din browser.
 */
const PUBLIC_ROOTS = [
  "app/layout.tsx",
  "app/global-error.tsx",
  "app/not-found.tsx",
  "app/(storefront)",
  "app/(checkout)",
  "app/(oferta)",
  "app/(auth)/autentificare",
  "app/(auth)/inregistrare",
  "app/(auth)/recuperare-parola",
  "app/(auth)/resetare-parola",
  "app/(auth)/verificare-email",
  "app/(auth)/layout.tsx",
  "app/(maintenance)",
];

/** `messages/ro.ts` și tot ce aduce el în plus față de textele vitrinei. */
const ADMIN_TEXTS =
  /^apps\/web\/src\/messages\/(index|ro|admin-[a-z-]+-ro|digital-admin-ro|install-ro)\.ts$/;

describe("textele de administrare nu ajung în JavaScript-ul vitrinei", () => {
  it(
    "niciun modul al paginilor publice din browser nu aduce textele de administrare",
    { timeout: 60_000 },
    () => {
      const modules = clientModules(PUBLIC_ROOTS);
      // garda are ce verifica: coșul, checkout-ul și textele lor sunt printre module
      expect(modules.size).toBeGreaterThan(40);
      expect([...modules.keys()]).toContain("apps/web/src/messages/store-ro.ts");
      const offenders = [...modules]
        .filter(([name]) => ADMIN_TEXTS.test(name))
        .map(([, module]) => module.chain);
      expect(offenders).toEqual([]);
    },
  );
});
