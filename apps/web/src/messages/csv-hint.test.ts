import { describe, expect, it } from "vitest";
import { getMessages } from "./index";

describe("indicația despre șablonul CSV", () => {
  it("trimite la delimitatorul cu care aplicația chiar scrie CSV-ul (TAB), nu la «;»", () => {
    const hint = getMessages().admin.productImport.upload.excelHelp;
    expect(hint).toContain("Date → Din text/CSV");
    expect(hint).toContain("delimitatorul TAB");
    expect(hint).not.toContain("„;”");
  });
});
