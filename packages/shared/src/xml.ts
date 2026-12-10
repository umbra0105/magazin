/**
 * XML sigur pentru fișierele publice generate de aplicație (sitemap, feed de produse): orice valoare din baza de date trece
 * prin `escapeXml`. XML 1.0 NU acceptă caractere de control (în afară de tab, rând nou și retur), U+FFFE, U+FFFF și
 * surogați singuri: un singur astfel de caracter într-un titlu face tot fișierul invalid, iar un feed invalid e respins
 * integral de Merchant Center. Funcții pure, fără dependențe.
 */

/** Caracterele pe care XML 1.0 nu le permite deloc (nici ca entitate): se elimină. */
// caracterele de control sunt tocmai ce se caută: XML 1.0 nu le acceptă
// eslint-disable-next-line no-control-regex
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
/** Surogați singuri (fără pereche): nu sunt text valid. Perechile (emoji) rămân. */
const LONE_SURROGATES = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export function stripInvalidXmlChars(text: string): string {
  return text.replace(INVALID_XML_CHARS, "").replace(LONE_SURROGATES, "");
}

export function escapeXml(text: string): string {
  return stripInvalidXmlChars(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
