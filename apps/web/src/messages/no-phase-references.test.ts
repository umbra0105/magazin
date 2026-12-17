import { describe, expect, it } from "vitest";
import { getMessages } from "./index";

/**
 * Un text vizibil în interfață nu trimite la o fază de dezvoltare («în Faza 13»): cine instalează pachetul nu are cum să știe ce
 * e o fază, iar textul rămâne greșit după ce faza s-a făcut (auditul de neutralitate, Faza 18d, `docs/08` §6). Funcțiile din
 * mesaje se apelează cu argumente simple, ca să se verifice și textele lor.
 */
function collect(value: unknown, path: string, out: Array<[string, string]>, depth = 0): void {
  if (depth > 12) return;
  if (typeof value === "string") out.push([path, value]);
  else if (typeof value === "function") {
    try {
      const result = (value as (...args: unknown[]) => unknown)(1, 1, 1, 1);
      if (typeof result === "string") out.push([path, result]);
    } catch {
      // funcție cu argumente de alt tip: textul ei se verifică prin celelalte teste
    }
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value))
      collect(child, `${path}.${key}`, out, depth + 1);
  }
}

describe("textele din interfață nu trimit la faze de dezvoltare", () => {
  it("niciun mesaj nu conține «Faza <număr>»", () => {
    const texts: Array<[string, string]> = [];
    collect(getMessages(), "messages", texts);
    expect(texts.length).toBeGreaterThan(1000);
    const found = texts.filter(([, text]) => /\bFaza \d/.test(text)).map(([path]) => path);
    expect(found).toEqual([]);
  });
});
