import { describe, expect, it } from "vitest";
import { isPhoneNumber } from "./phone";

describe("numărul de telefon dintr-un formular", () => {
  it.each(["0722 000 000", "+40 722.000.000", "(021) 000-00-00", "021/000000"])(
    "primește %s",
    (v) => {
      expect(isPhoneNumber(v)).toBe(true);
    },
  );

  it.each(["", "abc", "12345", "0722abc000", "sunați-mă", "1+234567"])("refuză «%s»", (v) => {
    expect(isPhoneNumber(v)).toBe(false);
  });
});
