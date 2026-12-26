/**
 * O legătură «/#nume» spre o secțiune a paginii de start: dacă secțiunea nu există (ascunsă, scoasă sau fără conținut),
 * legătura nu se arată; cea spre formularul de ofertă duce atunci la pagina de contact.
 */
const SECTION = /^\/?#([a-z][a-z0-9-]*)$/;
const OFFER_ANCHOR = "oferta";

export function sectionHref(href: string, anchors: ReadonlySet<string> | undefined): string | null {
  const name = SECTION.exec(href)?.[1];
  if (!name || !anchors || anchors.has(name)) return href;
  return name === OFFER_ANCHOR ? "/contact" : null;
}
