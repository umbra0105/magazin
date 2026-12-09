import { randomInt } from "node:crypto";
import { VOUCHER_ALPHABET } from "../vouchers/voucher-codes";

/**
 * Codurile de cupon (Faza 17a). Cele generate au un prefix opțional și o parte aleatoare din același alfabet fără caractere
 * ambigue ca voucherele, aleasă cu generatorul criptografic. Cele scrise de administrator pot fi cuvinte («VARA10»). În bază
 * stă forma NORMALIZATĂ: majuscule, cifre și «-».
 * ⚠️ Codul aduce o reducere: nu intră în loguri, în `audit_log`, în adrese, în analytics sau în mesaje de eroare.
 */
export const DISCOUNT_ALPHABET = VOUCHER_ALPHABET;
export const DISCOUNT_RANDOM_LENGTH = 12;
export const DISCOUNT_PREFIX_MAX = 20;
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,39}$/;

type RandomInt = (min: number, max: number) => number;

/** Ce a scris omul, adus la forma din bază; `null` când nu poate fi un cod. */
export function normalizeDiscountCode(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 100) return null;
  const compact = input.replace(/\s/g, "").toUpperCase();
  return CODE_PATTERN.test(compact) ? compact : null;
}

/** Prefixul unui lot: gol sau litere și cifre; `null` când nu poate fi folosit. */
export function parseDiscountPrefix(input: string): string | null {
  const prefix = input.trim().toUpperCase();
  return prefix.length <= DISCOUNT_PREFIX_MAX && /^[A-Z0-9]*$/.test(prefix) ? prefix : null;
}

export function generateDiscountCode(prefix: string, random: RandomInt = randomInt): string {
  let body = "";
  for (let i = 0; i < DISCOUNT_RANDOM_LENGTH; i += 1) {
    body += DISCOUNT_ALPHABET[random(0, DISCOUNT_ALPHABET.length)];
  }
  return prefix === "" ? body : `${prefix}-${body}`;
}
