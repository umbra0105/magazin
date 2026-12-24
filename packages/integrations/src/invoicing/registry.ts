import type { ApiRateLimiter, InvoiceProvider, InvoiceProviderCode } from "@ecom/shared";
import type { DemoGuardEnv } from "../payments/demo-guard";
import { DemoInvoiceProvider } from "./demo";
import type { FetchLike } from "./http";
import { OblioProvider, type OblioManagement } from "./oblio";

/** Singura fabrică de furnizori de facturare: din cod, credențialele decriptate (doar pe server) și mod. */
export interface BuildInvoiceProviderInput {
  code: InvoiceProviderCode;
  credentials: Readonly<Record<string, string>>;
  env: DemoGuardEnv;
  fetch?: FetchLike;
  now?: () => Date;
  /** Oblio: limitatorul comun al apelurilor și gestiunea din care descarcă facturile (`null` = fără descărcare). */
  limiter?: ApiRateLimiter;
  stock?: OblioManagement | null;
  /** Oblio: cât se poate aștepta limita de apeluri (citirea de stoc poate aștepta mai mult). */
  maxWaitMs?: number;
  /** Doar teste: emiterea DEMO eșuează cu acest cod. */
  demoFailWith?: { code: string; message: string } | null;
}

export function buildInvoiceProvider(input: BuildInvoiceProviderInput): InvoiceProvider {
  const c = input.credentials;
  switch (input.code) {
    case "oblio":
      return new OblioProvider({
        credentials: {
          email: c["email"] ?? "",
          apiKey: c["apiKey"] ?? "",
          cif: c["cif"] ?? "",
          invoiceSeries: c["invoiceSeries"] ?? "",
          proformaSeries: c["proformaSeries"] ?? "",
          taxName: c["taxName"] ?? "",
          zeroTaxName: c["zeroTaxName"] ?? "",
        },
        stock: input.stock ?? null,
        ...(input.maxWaitMs !== undefined ? { maxWaitMs: input.maxWaitMs } : {}),
        ...(input.limiter ? { limiter: input.limiter } : {}),
        ...(input.fetch ? { fetch: input.fetch } : {}),
        ...(input.now ? { now: input.now } : {}),
      });
    case "demo":
      return new DemoInvoiceProvider({
        env: input.env,
        ...(input.now ? { now: input.now } : {}),
        ...(input.demoFailWith ? { failWith: input.demoFailWith } : {}),
      });
  }
}
