/**
 * Legăturile scrise de administrator (butoanele blocurilor și elementele de meniu cu adresă proprie). Se acceptă DOAR
 * «https://…» sau o cale internă care începe cu «/». Orice altă schemă (`javascript:`, `data:`, `http:`, `mailto:` …),
 * adresele relative la protocol («//alt-site») și formele care păcălesc browserul (bară inversă, spații, caractere de
 * control) se refuză. Aceeași regulă la scriere și la afișare.
 */

export const LINK_MAX = 500;

/** Spații, caractere de control (C0, DEL, C1), bară inversă sau caractere invizibile: browserul le poate interpreta altfel. */
function hasForbiddenCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x20 || (code >= 0x7f && code <= 0xa0)) return true;
    if ((code >= 0x200b && code <= 0x200f) || code === 0x2028 || code === 0x2029) return true;
    if (code === 0x2060 || code === 0xfeff || char === "\\" || /\s/u.test(char)) return true;
  }
  return false;
}

export function isInternalPath(value: string): boolean {
  return value.startsWith("/") && !value.startsWith("//");
}

export function isExternalHttps(value: string): boolean {
  if (!/^https:\/\/[^/?#]/i.test(value)) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" && url.hostname !== "" && url.username === "" && url.password === ""
    );
  } catch {
    return false;
  }
}

export function isSafeLink(value: string): boolean {
  if (value.length === 0 || value.length > LINK_MAX || hasForbiddenCharacter(value)) return false;
  return isInternalPath(value) || isExternalHttps(value);
}

export const LINK_MESSAGE =
  "Scrie o adresă din magazin care începe cu «/» sau o adresă externă care începe cu «https://».";
