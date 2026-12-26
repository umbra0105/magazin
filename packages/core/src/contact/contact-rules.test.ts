import { describe, expect, it } from "vitest";
import { parseContactInput } from "./contact-rules";

const base = {
  name: "Ana",
  email: "ana@exemplu.test",
  message: "Aș vrea o ofertă.",
  consent: true,
};

const phoneError = (input: Record<string, unknown>): string | undefined => {
  try {
    parseContactInput(input);
    return undefined;
  } catch (error) {
    return (error as { details?: { fields?: Record<string, string> } }).details?.fields?.phone;
  }
};

describe("telefonul în cererea de ofertă", () => {
  it("un text care nu e număr e refuzat cu mesaj la câmpul lui", () => {
    expect(phoneError({ ...base, form: "offer", phone: "abc" })).toMatch(/număr de telefon valid/);
    expect(phoneError({ ...base, form: "offer" })).toMatch(/Scrie numărul/);
    expect(phoneError({ ...base, form: "offer", phone: "0722 000 000" })).toBeUndefined();
  });

  it("formularul de contact rămâne cum era: telefonul e opțional și liber", () => {
    expect(phoneError({ ...base, phone: "seara" })).toBeUndefined();
  });
});
