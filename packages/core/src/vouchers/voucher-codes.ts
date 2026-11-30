import { randomInt } from "node:crypto";

/**
 * Codurile de voucher (Faza 15c, decizia 9): prefixul configurabil, apoi 16 simboluri dintr-un alfabet de 32 fără litere și cifre
 * ambigue (80 de biți), alese cu generatorul criptografic. În bază stă forma NORMALIZATĂ (majuscule, fără separatoare).
 * ⚠️ Codul valorează bani: nu intră în loguri, în `audit_log`, în adrese, în analytics sau în mesaje de eroare.
 */
export const VOUCHER_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const VOUCHER_RANDOM_LENGTH = 16;
const CODE_PATTERN = /^[A-Z0-9]{16,40}$/;

type RandomInt = (min: number, max: number) => number;

export function generateVoucherCode(prefix: string, random: RandomInt = randomInt): string {
  let body = "";
  for (let i = 0; i < VOUCHER_RANDOM_LENGTH; i++) {
    body += VOUCHER_ALPHABET[random(0, VOUCHER_ALPHABET.length)];
  }
  return `${prefix}${body}`;
}

/** Ce a scris omul, adus la forma din bază; `null` când nu poate fi un cod (fără niciun detaliu despre motiv). */
export function normalizeVoucherCode(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 100) return null;
  const compact = input.replace(/[\s-]/g, "").toUpperCase();
  return CODE_PATTERN.test(compact) ? compact : null;
}

const groups = (value: string): string => value.match(/.{1,4}/g)?.join("-") ?? "";

/** Pentru afișare și email: ultimele 16 simboluri grupate câte 4, cu prefixul (dacă există) în față. */
export function formatVoucherCode(code: string): string {
  const prefix = code.slice(0, -VOUCHER_RANDOM_LENGTH);
  const body = groups(code.slice(-VOUCHER_RANDOM_LENGTH));
  return prefix === "" ? body : `${prefix}-${body}`;
}

export const voucherLastFour = (code: string): string => code.slice(-4);

/** Forma din liste: doar ultimele 4 simboluri. */
export const maskVoucherCode = (code: string): string => `••••-••••-••••-${voucherLastFour(code)}`;
