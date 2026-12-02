import { sanitizeHtml, type Attributes } from "../../catalog/rich-text/html-engine";
import { ALLOWED_ATTRIBUTES, ALLOWED_SCHEMES, ALLOWED_TAGS } from "../../catalog/rich-text/rules";
import { isSafeLink } from "../links";

/**
 * Legăturile din «Text liber»: DOAR «https://…» sau cale internă cu «/» (mai strict decât descrierile de produs, care
 * permit și http, mailto și tel). Funcțiile de aici doar citesc și scot legături; curățarea HTML-ului rămâne a
 * sanitizatorului comun. Se folosește același motor de parsare, deci entitățile din `href` sunt deja decodate.
 */

/** Aceeași listă albă ca a sanitizatorului: pe HTML deja curat, rescrierea nu schimbă nimic în afară de legături. */
const SAME_AS_SANITIZER = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: ALLOWED_ATTRIBUTES,
  allowedSchemes: ALLOWED_SCHEMES,
  parser: { decodeEntities: true },
} as const;

const allowed = (href: string): boolean => isSafeLink(href.trim());

/** Valorile `href` ale tuturor legăturilor din HTML (cele fără `href` nu sunt legături). */
function linkTargets(html: string): string[] {
  const found: string[] = [];
  // parserul cheamă transformarea pentru fiecare <a> din intrare, cu entitățile din href deja decodate
  sanitizeHtml(html, {
    allowedTags: ["a"],
    allowedAttributes: {},
    parser: { decodeEntities: true },
    transformTags: {
      a: (tagName: string, attribs: Attributes) => {
        if (attribs["href"] !== undefined) found.push(attribs["href"]);
        return { tagName, attribs };
      },
    },
  });
  return found;
}

export function hasForbiddenLink(html: string): boolean {
  return linkTargets(html).some((href) => !allowed(href));
}

/** Pe HTML deja sanitizat: legăturile nepermise devin text; restul rămâne neatins. */
export function unwrapForbiddenLinks(html: string): string {
  if (!hasForbiddenLink(html)) return html;
  const removals = new WeakSet<object>();
  return sanitizeHtml(html, {
    ...SAME_AS_SANITIZER,
    transformTags: {
      a: (tagName: string, attribs: Attributes) => {
        if (!allowed(attribs["href"] ?? "")) removals.add(attribs);
        return { tagName, attribs };
      },
    },
    exclusiveFilter: (frame) => (removals.has(frame.attribs) ? "excludeTag" : false),
  });
}
