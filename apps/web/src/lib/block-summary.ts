/**
 * Rezumatul și miniatura unui bloc (docs/17 §4, 6c), pentru cardul restrâns și pentru blocurile salvate. Funcții pure, fără
 * import din nucleu (se folosesc și în componente client) și fără listă de tipuri: se uită la numele uzuale ale câmpurilor.
 */

type Data = Readonly<Record<string, unknown>>;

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

export function blockSummary(data: Data): string {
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
