/**
 * Textele cu parte variabilă. Mesajele sunt funcții; ca să poată fi schimbate, fiecare are aici numele variabilelor și, când
 * forma depinde de valoare (1 produs / 2 produse / 20 de produse), variantele ei. Textul implicit al unei variante se scoate
 * chiar din funcție, deci un text schimbat de o versiune nouă apare și în editor. Un test compară, pentru multe valori,
 * textul refăcut din șablon cu cel al funcției.
 */

export interface TextVariant {
  /** `""` când textul are o singură formă. */
  id: string;
  /** Când se folosește, pe românește; `""` la forma unică. */
  label: string;
  when: (args: readonly unknown[]) => boolean;
  /** Valorile cu care se scoate șablonul implicit din funcție (argumentele lipsă primesc numele variabilei). */
  probe?: Readonly<Record<number, unknown>>;
  /** Șablonul implicit scris aici, când nu se poate scoate din funcție (valori calculate). */
  template?: string;
  /** Variabilele, când nu sunt chiar argumentele. */
  values?: (args: readonly unknown[]) => Record<string, string>;
}

export interface TextSpec {
  vars: readonly string[];
  variants: readonly TextVariant[];
  /** Cum se scrie un argument în text (implicit: ca atare). */
  format?: Readonly<Record<number, (value: unknown) => string>>;
}

const number = (value: unknown): number => Number(value);

/** Numărul scris românește, ca în `pluralRo`. */
const ro = (value: unknown): string => number(value).toLocaleString("ro-RO");

const always: TextVariant["when"] = () => true;

const single: readonly TextVariant[] = [{ id: "", label: "", when: always }];

/** Text cu variabile și o singură formă. */
export const text = (...vars: string[]): TextSpec => ({ vars, variants: single });

const isFew = (value: number): boolean => {
  const tail = Math.abs(value) % 100;
  return value === 0 || (tail >= 1 && tail <= 19);
};

const pluralForms = (at: number): TextVariant[] => [
  { id: "one", label: "pentru 1", when: (args) => number(args[at]) === 1, probe: { [at]: 1 } },
  {
    id: "few",
    label: "pentru 2–19",
    when: (args) => isFew(number(args[at])),
    probe: { [at]: 7 },
  },
  { id: "many", label: "de la 20 în sus («de»)", when: always, probe: { [at]: 37 } },
];

/** Formele de plural ale argumentului `at`; numărul se scrie cu separator de mii. */
export const plural = (at: number, ...vars: string[]): TextSpec => ({
  vars,
  variants: pluralForms(at),
  format: { [at]: ro },
});

const zero = (at: number): TextVariant => ({
  id: "zero",
  label: "pentru 0",
  when: (args) => number(args[at]) === 0,
  probe: { [at]: 0 },
});

/** Ca `plural`, cu un text aparte pentru zero. */
export const pluralZero = (at: number, ...vars: string[]): TextSpec => ({
  vars,
  variants: [zero(at), ...pluralForms(at)],
  format: { [at]: ro },
});

/** O formă pentru exact 1 și una pentru restul. */
export const oneOrMore = (at: number, ...vars: string[]): TextSpec => ({
  vars,
  variants: [
    { id: "one", label: "pentru 1", when: (args) => number(args[at]) === 1, probe: { [at]: 1 } },
    { id: "other", label: "pentru celelalte numere", when: always },
  ],
});

/** O formă când argumentul `at` există și una când lipsește (`null` sau gol). */
export const optional = (at: number, ...vars: string[]): TextSpec => ({
  vars,
  variants: [
    { id: "with", label: `când există ${vars[at] ?? ""}`, when: (args) => Boolean(args[at]) },
    { id: "without", label: `fără ${vars[at] ?? ""}`, when: always, probe: { [at]: "" } },
  ],
});

export const lowercase = (value: unknown): string => String(value).toLocaleLowerCase("ro-RO");

export const formatRo = ro;
export const asNumber = number;
export const pluralVariants = pluralForms;

/* ---------- aplicarea unui șablon ---------- */

export const PLACEHOLDER = /\{([a-z][a-z_]*)\}/g;

export const placeholdersOf = (template: string): string[] => [
  ...new Set([...template.matchAll(PLACEHOLDER)].map((match) => match[1] as string)),
];

export const variantOf = (spec: TextSpec, args: readonly unknown[]): TextVariant =>
  spec.variants.find((variant) => variant.when(args)) as TextVariant;

export function valuesOf(
  spec: TextSpec,
  variant: TextVariant,
  args: readonly unknown[],
): Record<string, string> {
  if (variant.values) return variant.values(args);
  return Object.fromEntries(
    spec.vars.map((name, index) => [
      name,
      spec.format?.[index]?.(args[index]) ?? String(args[index]),
    ]),
  );
}

export const fill = (template: string, values: Readonly<Record<string, string>>): string =>
  // funcție în loc de șir: «$&» dintr-o valoare rămâne text
  template.replace(PLACEHOLDER, (whole, name: string) => values[name] ?? whole);

/** Șablonul implicit al unei variante, scos din funcția mesajului. */
export function defaultTemplate(
  spec: TextSpec,
  variant: TextVariant,
  original: (...args: never[]) => string,
): string {
  if (variant.template !== undefined) return variant.template;
  const probe = variant.probe ?? {};
  // semne din zona de uz privat: nici un număr de probă, nici trecerea la litere mici nu le ating
  const sentinel = (index: number): string => String.fromCharCode(0xe000 + index);
  const args = spec.vars.map((_, index) => (index in probe ? probe[index] : sentinel(index)));
  let out = (original as (...all: unknown[]) => string)(...args);
  spec.vars.forEach((name, index) => {
    out = out.replaceAll(sentinel(index), `{${name}}`);
    const value = probe[index];
    if (typeof value === "number" && value !== 0) out = out.replaceAll(ro(value), `{${name}}`);
  });
  return out;
}
