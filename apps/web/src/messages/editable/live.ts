/**
 * Mesajele vitrinei, citite în momentul folosirii: același obiect ca înainte, dar fiecare text își caută înlocuirea
 * administratorului. Fără nimic schimbat, întoarce exact valoarea din cod (funcțiile rulează neschimbate).
 */
import { TEXT_SPECS } from "./specs";
import { fill, valuesOf, variantOf, type TextSpec } from "./templates";
import { activeOverlay } from "./text-store";

/** Ce nu e text de citit de client: valori folosite de cod și textele galeriei de design (doar în dezvoltare). */
const NOT_TEXT =
  /^(storefront\.contact\.consentVersion$|storefront\.gallery(\.|$)|auth\.twoFactor(\.|$))/;

export const isEditableTextPath = (path: string): boolean => !NOT_TEXT.test(path);

export const variantKey = (key: string, variant: string): string =>
  variant === "" ? key : `${key}#${variant}`;

function readText(key: string, original: string): string {
  const overlay = activeOverlay();
  const value = overlay.texts[key] ?? original;
  return overlay.decorate ? overlay.decorate(key, value) : value;
}

function readTemplate(
  key: string,
  spec: TextSpec,
  original: (...args: never[]) => string,
  args: readonly unknown[],
): string {
  const overlay = activeOverlay();
  const variant = variantOf(spec, args);
  const full = variantKey(key, variant.id);
  const template = overlay.texts[full];
  const value =
    template === undefined
      ? (original as (...all: unknown[]) => string)(...args)
      : fill(template, valuesOf(spec, variant, args));
  return overlay.decorate ? overlay.decorate(full, value) : value;
}

type Original = (...args: never[]) => string;

/** Funcția mesajului; originalul rămâne la vedere pentru registrul textelor. */
export interface LiveText {
  (...args: unknown[]): string;
  readonly original: Original;
}

function liveFunction(key: string, original: Original): LiveText {
  const spec = TEXT_SPECS[key];
  const wrapped = ((...args: unknown[]) =>
    spec
      ? readTemplate(key, spec, original, args)
      : (original as (...all: unknown[]) => string)(...args)) as LiveText;
  return Object.defineProperty(wrapped, "original", { value: original });
}

/** Obiectul cu aceeași formă, cu textele (la orice adâncime) devenite proprietăți care se citesc la folosire. */
export function liveTexts<T extends object>(source: T, prefix = ""): T {
  const target = (Array.isArray(source) ? [] : {}) as Record<string, unknown>;
  for (const [name, value] of Object.entries(source)) {
    const path = prefix === "" ? name : `${prefix}.${name}`;
    if (!isEditableTextPath(path)) {
      target[name] = value;
    } else if (typeof value === "string") {
      Object.defineProperty(target, name, {
        enumerable: true,
        get: () => readText(path, value),
      });
    } else if (typeof value === "function") {
      target[name] = liveFunction(path, value as Original);
    } else if (value !== null && typeof value === "object") {
      target[name] = liveTexts(value, path);
    } else {
      target[name] = value;
    }
  }
  return target as T;
}
