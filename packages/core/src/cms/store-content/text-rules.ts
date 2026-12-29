/** Ce se poate scrie într-un text al magazinului: text simplu, cu variabilele lui păstrate. */

export interface TextRule {
  /** Textul din cod. */
  original: string;
  /** Variabilele pe care textul le poate folosi. */
  vars: readonly string[];
  /** Cerut de lege: nu se schimbă. */
  locked: boolean;
}

export const TEXT_MAX_LENGTH = 2000;

const PLACEHOLDER = /\{([^{}]*)\}/g;

/** Semnele invizibile ale previzualizării, ajunse în câmp prin copiere. */
const INVISIBLE = /\u200B|\u200C|\u200D|\u2063|\u2064|\uFEFF/g;

export const cleanText = (value: string): string =>
  value.replace(INVISIBLE, "").replace(/\r\n?/g, "\n").trim();

const namesIn = (text: string): string[] => [
  ...new Set([...text.matchAll(PLACEHOLDER)].map((match) => match[1] as string)),
];

const braced = (names: readonly string[]): string => names.map((name) => `{${name}}`).join(", ");

/** Mesajul de arătat când textul (deja curățat) nu se poate salva; `null` când e bun. */
export function textProblem(rule: TextRule, value: string): string | null {
  if (rule.locked) return "Textul acesta este cerut de lege și nu se poate schimba.";
  if (value === "") {
    return "Textul nu poate fi gol. Ca să revii la cel original, alege «Revino la textul original».";
  }
  if (value.length > TEXT_MAX_LENGTH) {
    return `Textul poate avea cel mult ${TEXT_MAX_LENGTH} de caractere.`;
  }
  const used = namesIn(value);
  const unknown = used.filter((name) => !rule.vars.includes(name));
  if (unknown.length > 0) {
    return rule.vars.length === 0
      ? `Textul acesta nu are variabile: scoate acoladele din ${braced(unknown)}.`
      : `${braced(unknown)} nu e o variabilă a acestui text. Poți folosi: ${braced(rule.vars)}.`;
  }
  const missing = namesIn(rule.original).filter((name) => !used.includes(name));
  return missing.length === 0
    ? null
    : `Textul trebuie să păstreze ${braced(missing)}: acolo apare partea care se schimbă.`;
}
