import type { LegalKind } from "@ecom/shared";
import { legalTitlesRo } from "@ecom/shared/legal-texts-ro";
import { sanitizeLegalHtml } from "../content";
import type { LegalFacts } from "../facts";
import { anpcTemplate } from "./anpc";
import { cookiesTemplate } from "./cookies";
import { markerLabel, renderTemplate, stringsOf, type LegalTemplate } from "./engine";
import { gdprTemplate } from "./gdpr";
import { privacyTemplate } from "./privacy";
import { returnsTemplate } from "./returns";
import { termsTemplate } from "./terms";

export const LEGAL_TEMPLATES: Readonly<Record<LegalKind, LegalTemplate>> = {
  terms: termsTemplate,
  privacy: privacyTemplate,
  cookies: cookiesTemplate,
  returns: returnsTemplate,
  gdpr: gdprTemplate,
  anpc: anpcTemplate,
};

export interface LegalDraftText {
  title: string;
  /** Deja curățat cu sanitizatorul comun. */
  html: string;
  templateVersion: number;
  /** Ce a presupus generatorul; doar pentru administrare. */
  notes: string[];
}

export function renderLegalDraft(kind: LegalKind, facts: LegalFacts): LegalDraftText {
  const template = LEGAL_TEMPLATES[kind];
  return {
    title: legalTitlesRo[kind],
    html: sanitizeLegalHtml(renderTemplate(template, facts).html),
    templateVersion: template.version,
    notes: template.notes(facts),
  };
}

/**
 * Ce s-ar schimba în ciornă dacă s-ar genera acum: numele valorilor diferite față de datele de atunci (gol = nimic). Se
 * compară același șablon pe cele două seturi de date, deci contează doar datele.
 */
export function changedLegalData(kind: LegalKind, before: LegalFacts, now: LegalFacts): string[] {
  const template = LEGAL_TEMPLATES[kind];
  const old = renderTemplate(template, before);
  const fresh = renderTemplate(template, now);
  if (old.html === fresh.html) return [];
  const labels = [...new Set([...Object.keys(old.values), ...Object.keys(fresh.values)])]
    .filter((token) => old.values[token] !== fresh.values[token])
    .map(markerLabel);
  return labels.length > 0 ? [...new Set(labels)] : ["metodele și funcțiile active"];
}

export const templateStrings = (kind: LegalKind): string[] => stringsOf(LEGAL_TEMPLATES[kind]);
