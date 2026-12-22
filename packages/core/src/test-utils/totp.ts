import { totpCodeAt, totpStepAt } from "../auth/totp";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Secretul din adresa `otpauth://` (base32 fără umplutură), în forma în care îl folosește pluginul (șir UTF-8). */
export function totpSecretFromUri(uri: string): string {
  const encoded = new URL(uri).searchParams.get("secret");
  if (!encoded) throw new Error("adresa otpauth nu are secret");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of encoded) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error("secret base32 greșit");
    value = ((value << 5) | index) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >> bits) & 0xff);
    }
  }
  return Buffer.from(bytes).toString("utf8");
}

/** Codul de acum (`offset` în pași de 30 de secunde). */
export const totpCodeNow = (secret: string, offset = 0): string =>
  totpCodeAt(secret, totpStepAt(Date.now()) + offset);
