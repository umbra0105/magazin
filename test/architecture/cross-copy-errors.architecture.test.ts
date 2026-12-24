import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findClassChecks } from "../support/class-checks";

/**
 * Locurile din inventarul `instanceof` (FINISAJE, «Inventar 1»–«6») unde eroarea poate veni din altă copie a modulului
 * (serviciu sau furnizor ținut pe proces). Acolo se recunoaște după cod și formă, nu după clasă.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));

const SITES: readonly [file: string, classes: readonly string[]][] = [
  ["apps/web/src/app/(storefront)/cos/actions.ts", ["CartError", "VoucherError"]],
  ["apps/web/src/app/(storefront)/cont/actions.ts", ["DomainError"]],
  ["packages/core/src/offers/offer-service.ts", ["CartError", "OrderError", "DomainError"]],
  ["packages/core/src/digital/digital-access.ts", ["IntegrationError"]],
  ["apps/web/src/app/(admin)/admin/clienti/puncte/actions.ts", ["DomainError"]],
  ["apps/web/src/app/(admin)/admin/clienti/puncte/[id]/page.tsx", ["DomainError"]],
  ["apps/web/src/app/(admin)/admin/clienti/vouchere/actions.ts", ["DomainError"]],
  ["apps/web/src/app/(admin)/admin/setari/vouchere/actions.ts", ["DomainError"]],
  ["packages/core/src/payments/payment-processor.ts", ["WebhookRejectedError"]],
  ["packages/core/src/invoicing/invoice-service.ts", ["IntegrationError"]],
  [
    "apps/web/src/app/(admin)/admin/marketing/feed-merchant/actions.ts",
    ["ValidationError", "FeedAdminError"],
  ],
];

describe("erorile din altă copie a modulului se recunosc după cod", () => {
  it.each(SITES)("%s", (path, classes) => {
    const content = readFileSync(root + path, "utf8");
    const found = findClassChecks([{ path, content }]).filter((hit) =>
      classes.some((name) => hit.endsWith(` ${name}`)),
    );
    expect(found).toEqual([]);
  });
});
