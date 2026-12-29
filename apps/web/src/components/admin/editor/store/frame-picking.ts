import { markedHashes } from "@/messages/editable/marks";

/**
 * Apăsarea în cadrul cu magazinul: din semnele invizibile ale textelor aflate sub deget se află ce se poate schimba.
 * Totul se face din fereastra editorului (aceeași origine); în pagina magazinului nu se pune niciun script.
 */
const ATTRIBUTES = ["placeholder", "aria-label", "title", "alt", "value"] as const;
/** Peste atâtea texte, apăsarea a fost pe o zonă mare, nu pe un text anume. */
const TOO_MANY = 8;
const STYLE_ID = "editor-magazin-hover";

/** Semnele de pe element: din textul lui (cu urmașii) și din atributele lui și ale urmașilor. */
function hashesOf(element: Element): number[] {
  const found = [...markedHashes(element.textContent ?? "")];
  const selector = ATTRIBUTES.map((name) => `[${name}]`).join(",");
  for (const node of [element, ...element.querySelectorAll(selector)]) {
    for (const name of ATTRIBUTES) {
      const value = node.getAttribute(name);
      if (value) found.push(...markedHashes(value));
    }
  }
  return [...new Set(found)];
}

export interface Picked {
  hashes: number[];
  /** A fost apăsat un logo (imaginea din antet sau din subsol). */
  logo: boolean;
}

/** Urcă de la elementul apăsat până la primul care are cel puțin un text marcat. */
export function pickAt(target: Element): Picked {
  if (target.tagName === "IMG" && target.closest("header, footer")) {
    return { hashes: [], logo: true };
  }
  for (
    let node: Element | null = target;
    node && node.tagName !== "BODY";
    node = node.parentElement
  ) {
    const hashes = hashesOf(node);
    if (hashes.length > 0) {
      return { hashes: hashes.length > TOO_MANY ? [] : hashes, logo: false };
    }
  }
  return { hashes: [], logo: false };
}

/** Conturul de sub cursor, cu culoarea textului paginii. */
export function addHoverStyle(document: Document): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent =
    "[data-editor-hover]{outline:2px dashed currentColor;outline-offset:2px;cursor:pointer}";
  document.head.append(style);
}
