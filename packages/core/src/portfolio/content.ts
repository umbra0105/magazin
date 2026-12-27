import { z } from "zod";
import { hasForbiddenBlogLink, sanitizeBlogHtml } from "../cms/blog-content";
import { LINK_MESSAGE } from "../cms/links";
import {
  PORTFOLIO_ANSWER_MAX,
  PORTFOLIO_EQUIPMENT_ITEM_MAX,
  PORTFOLIO_QUESTION_MAX,
  PORTFOLIO_STEP_TEXT_MAX,
  PORTFOLIO_STEP_TITLE_MAX,
} from "./constants";

/**
 * Conținutul unei lucrări. Textele bogate trec prin același sanitizator ca articolele de blog, FĂRĂ imagini (fotografiile
 * lucrării stau în galerie); etapele, echipamentele și întrebările sunt text simplu (afișat ca text, niciodată ca HTML).
 */

/** Curățarea unui text bogat: `null` când nu rămâne nimic. */
export function sanitizePortfolioHtml(html: string | null): string | null {
  return html === null ? null : sanitizeBlogHtml(html, new Set()).html;
}

/** Mesajul pentru o legătură nepermisă, sau `null`. */
export function portfolioLinkProblem(html: string): string | null {
  return hasForbiddenBlogLink(html) ? LINK_MESSAGE : null;
}

export interface PortfolioGalleryItem {
  mediaId: string;
  alt: string;
}
export interface PortfolioStep {
  title: string;
  text: string;
}
export interface PortfolioQuestion {
  question: string;
  answer: string;
}

const gallerySchema = z.array(z.object({ mediaId: z.string().min(1).max(40), alt: z.string() }));
const stepSchema = z.object({
  title: z.string().min(1).max(PORTFOLIO_STEP_TITLE_MAX),
  text: z.string().max(PORTFOLIO_STEP_TEXT_MAX),
});
const equipmentSchema = z.string().min(1).max(PORTFOLIO_EQUIPMENT_ITEM_MAX);
const questionSchema = z.object({
  question: z.string().min(1).max(PORTFOLIO_QUESTION_MAX),
  answer: z.string().min(1).max(PORTFOLIO_ANSWER_MAX),
});

/** Citirea listelor JSON din bază: un element care nu mai are forma bună se sare, nu strică pagina. */
function items<T>(schema: z.ZodType<T>, value: unknown): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const parsed = schema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

export const readGallery = (value: unknown): PortfolioGalleryItem[] =>
  items(gallerySchema.element, value);
export const readSteps = (value: unknown): PortfolioStep[] => items(stepSchema, value);
export const readEquipment = (value: unknown): string[] => items(equipmentSchema, value);
export const readQuestions = (value: unknown): PortfolioQuestion[] => items(questionSchema, value);
