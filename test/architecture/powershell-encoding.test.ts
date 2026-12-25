import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Windows PowerShell 5.1 (`powershell -File …`, comanda din instrucțiuni) citește un script fără BOM ca ANSI:
 * diacriticele se strică, iar scriptul nu se mai poate analiza. Orice `.ps1` cu caractere în afara ASCII începe
 * deci cu BOM UTF-8.
 */
const root = join(import.meta.dirname, "..", "..");

describe("scripturile PowerShell", () => {
  const files = readdirSync(join(root, "scripts")).filter((name) => name.endsWith(".ps1"));

  it("există cel puțin un script de verificat", () => {
    expect(files).toContain("excel-csv-probe.ps1");
  });

  it.each(files)("%s se poate citi de Windows PowerShell 5.1", (name) => {
    const bytes = readFileSync(join(root, "scripts", name));
    const ascii = bytes.every((byte) => byte < 0x80);
    const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
    expect(ascii || bom).toBe(true);
  });
});
