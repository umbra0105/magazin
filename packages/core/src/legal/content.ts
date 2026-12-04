import { findLegalPlaceholders, ValidationError } from "@ecom/shared";
import { richTextToPlain } from "../catalog/rich-text/plain-text";
import { sanitizeBlockHtml } from "../cms/blocks/content";
import { hasForbiddenLink } from "../cms/blocks/rich-links";
import { cmsValidationError } from "../cms/errors";
import { LINK_MESSAGE } from "../cms/links";

/**
 * Textul paginilor legale (Faza 16d): aceeași curățare ca blocul «Text liber» (sanitizatorul comun, fără imagini, legături
 * doar https sau interne). UN SINGUR loc prin care textul ajunge în `legal_document_version.contentHtml`; la afișare se
 * curăță din nou cu aceeași funcție (nu avem încredere în ce e în bază).
 */
export const sanitizeLegalHtml = (html: string): string => sanitizeBlockHtml(html);

const contentProblem = (message: string) => cmsValidationError([{ path: "content", message }]);

/** La scriere: o legătură nepermisă refuză salvarea, cu mesajul la câmpul textului. */
export function prepareLegalContent(value: string): string {
  try {
    if (hasForbiddenLink(value)) throw contentProblem(LINK_MESSAGE);
    return sanitizeLegalHtml(value);
  } catch (error) {
    if (error instanceof ValidationError && !(error.details as { issues?: unknown })?.issues) {
      throw contentProblem(error.message);
    }
    throw error;
  }
}

/** Fără niciun cuvânt (o linie, spații sau liste goale nu sunt text). */
export const isLegalContentEmpty = (html: string): boolean =>
  richTextToPlain(html).replace(/[\s\u00a0\u200b-]+/gu, "") === "";

/**
 * Locurile «de completat» rămase: în titlu, în textul vizibil (chiar rupte de etichete) și în atributele HTML-ului (de
 * exemplu titlul unei legături), fiindcă și acelea ajung în pagină.
 */
export function legalPlaceholdersIn(title: string, html: string): string[] {
  return [
    ...new Set([
      ...findLegalPlaceholders(title),
      ...findLegalPlaceholders(richTextToPlain(html)),
      ...findLegalPlaceholders(html),
    ]),
  ];
}
