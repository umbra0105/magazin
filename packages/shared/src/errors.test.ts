import { describe, expect, it } from "vitest";
import { DomainError, IntegrationError, isErrorWithCode, ValidationError } from "./errors";

describe("recunoașterea după formă și cod stabil, nu după clasă", () => {
  /** Ce ar fi o eroare aruncată de altă copie a claselor: aceeași formă, altă clasă. */
  class ForeignError extends Error {
    readonly code: string;
    readonly details: unknown;
    constructor(code: string) {
      super("alta copie");
      this.code = code;
      this.details = undefined;
    }
  }

  it("recunoaște o eroare de domeniu a acestei copii sau a alteia, chiar cu detalii goale", () => {
    expect(isErrorWithCode(new IntegrationError("SHIPPING_REFUSED", "x"))).toBe(true);
    expect(isErrorWithCode(new ValidationError("x"))).toBe(true);
    expect(isErrorWithCode(new ForeignError("SHIPPING_REFUSED"))).toBe(true);
  });

  it("cu un cod cerut, cere exact acel cod", () => {
    const error = new ForeignError("SHIPPING_RATE_REFUSED");
    expect(isErrorWithCode(error, "SHIPPING_RATE_REFUSED")).toBe(true);
    expect(isErrorWithCode(error, "SHIPPING_REFUSED")).toBe(false);
  });

  it("nu ia drept erori de domeniu erorile de sistem, ale bazei sau obiectele care doar seamănă", () => {
    const system = Object.assign(new Error("x"), { code: "ECONNRESET" });
    const node = Object.assign(new Error("x"), { code: "ERR_INVALID_ARG", details: null });
    const database = Object.assign(new Error("x"), { code: "P2002", details: {} });
    const noDetails = Object.assign(new Error("x"), { code: "SHIPPING_PROVIDER_UNREACHABLE" });
    const plain = { code: "SHIPPING_REFUSED", details: undefined };
    for (const value of [
      system,
      database,
      noDetails,
      plain,
      new Error("x"),
      null,
      undefined,
      "x",
    ]) {
      expect(isErrorWithCode(value), String(value)).toBe(false);
    }
    // forma completă și cod cu «_»: se recunoaște (aceeași regulă ca în `lib/domain-error` din aplicația web)
    expect(isErrorWithCode(node)).toBe(true);
  });
});

describe("erori tipate", () => {
  it("DomainError păstrează codul stabil, mesajul și detaliile", () => {
    const error = new DomainError("ORDER_NOT_FOUND", "Comanda nu există", { id: 7 });
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe("ORDER_NOT_FOUND");
    expect(error.message).toBe("Comanda nu există");
    expect(error.details).toEqual({ id: 7 });
    expect(error.name).toBe("DomainError");
  });

  it("ValidationError are codul fix VALIDATION_ERROR și e DomainError", () => {
    const error = new ValidationError("Date invalide", { field: "email" });
    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.name).toBe("ValidationError");
    expect(error.details).toEqual({ field: "email" });
  });

  it("IntegrationError e DomainError cu cod stabil dat de apelant", () => {
    const error = new IntegrationError("STORAGE_FAILED", "Scrierea a eșuat", { status: 500 });
    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe("STORAGE_FAILED");
    expect(error.name).toBe("IntegrationError");
    expect(error.details).toEqual({ status: 500 });
  });
});
