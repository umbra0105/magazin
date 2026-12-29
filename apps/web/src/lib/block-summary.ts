/**
 * Rezumatul și miniatura unui bloc (docs/17 §4, 6c), pentru cardul restrâns și pentru blocurile salvate. Funcții pure, fără
 * import din nucleu (se folosesc și în componente client) și fără listă de tipuri: se uită la numele uzuale ale câmpurilor.
 */

import { CMS_TEXT_TOKENS } from "@ecom/shared/cms-texts-ro";

type Data = Readonly<Record<string, unknown>>;

/** Valorile semnelor «{magazin}» și «{slogan}»; fără ele, textul rămâne cum e scris. */
export interface SummaryValues {
  storeName: string;
  tagline: string;
}

const ENTITIES: Readonly<Record<string, string>> = {
  "&nbsp;": " ",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&amp;": "&",
};

/** Textul dintr-un HTML deja curățat; rezultatul se afișează ca text, nu ca HTML. */
const plainText = (html: string): string =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:nbsp|lt|gt|quot|#39|amp);/g, (entity) => ENTITIES[entity] ?? entity);

const collapse = (value: string): string => value.replace(/\s+/g, " ").trim();

const text = (value: unknown): string => (typeof value === "string" ? collapse(value) : "");

const isRecord = (value: unknown): value is Data =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function blockSummary(data: Data, values?: SummaryValues): string {
  const summary = rawSummary(data);
  if (!values) return summary;
  // funcție în loc de șir: «$&» dintr-un nume de magazin rămâne text
  return summary
    .replaceAll(CMS_TEXT_TOKENS.store, () => values.storeName)
    .replaceAll(CMS_TEXT_TOKENS.tagline, () => values.tagline);
}

function rawSummary(data: Data): string {
  const items = Array.isArray(data["items"]) ? data["items"] : [];
  return (
    text(data["title"]) ||
    text(data["label"]) ||
    (typeof data["html"] === "string" ? collapse(plainText(data["html"])) : "") ||
    text(data["text"]) ||
    items
      .map((item) => (isRecord(item) ? text(item["title"]) : ""))
      .filter(Boolean)
      .join(" · ")
  );
}

export function blockImageId(data: unknown): string | null {
  if (Array.isArray(data)) {
    for (const item of data) {
      const found = blockImageId(item);
      if (found) return found;
    }
    return null;
  }
  if (!isRecord(data)) return null;
  if (typeof data["mediaId"] === "string") return data["mediaId"];
  return blockImageId(Object.values(data));
}
