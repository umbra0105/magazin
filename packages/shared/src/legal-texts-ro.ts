import type { LegalKind } from "./legal";

/** Numele paginilor legale, folosite de administrare, de vitrină, de subsol și de ciornele noi. */
export const legalTitlesRo: Readonly<Record<LegalKind, string>> = {
  terms: "Termeni și condiții",
  privacy: "Politica de confidențialitate",
  cookies: "Politica de cookie-uri",
  returns: "Politica de retur",
  gdpr: "Drepturile persoanei vizate",
  anpc: "ANPC, SAL și SOL",
};
