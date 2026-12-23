import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  STOCK_REPORT_MAX_BYTES,
  STOCK_REPORT_MAX_SHEET_ROWS,
  readSpreadsheetGrid,
} from "./stock-report-reader";
import {
  XLSX,
  setCell,
  workbookBuffer,
  type TestWorkbookFormat,
} from "./test-utils/report-workbook";

const FORMATS: TestWorkbookFormat[] = ["xls", "xlsx"];

/** Foaie cu antet și un rând de date; A2 = codul, B2 = cantitatea, C2 = textul. */
const AOA: unknown[][] = [
  ["Cod", "Cantitate", "Denumire"],
  ["00123", 12, "Șurub de probă"],
];

const book = (format: TestWorkbookFormat = "xlsx"): Buffer => workbookBuffer([AOA], format);

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code ?? "FĂRĂ COD";
  }
  return "NU A ARUNCAT";
}

/** Citește foaia cu celula `address` înlocuită și întoarce celula citită. */
async function readCell(
  format: TestWorkbookFormat,
  address: "A2" | "B2" | "C2",
  cell: Parameters<typeof setCell>[2],
) {
  const file = workbookBuffer([AOA], format, (sheet) => setCell(sheet, address, cell));
  const column = address.charCodeAt(0) - 65;
  return (await readSpreadsheetGrid(file)).rows[1]?.cells[column];
}

describe("readSpreadsheetGrid: foaia", () => {
  it.each(FORMATS)(
    "rândurile au numărul din Excel și păstrează diacriticele (%s)",
    async (format) => {
      const result = await readSpreadsheetGrid(book(format));
      expect(result.format).toBe(format);
      expect(result.rows.map((r) => r.rowNumber)).toEqual([1, 2]);
      expect(result.rows[1]?.cells.map((c) => c.text)).toEqual(["00123", "12", "Șurub de probă"]);
    },
  );

  it("citește doar prima foaie", async () => {
    const second = [["DIN-A-DOUA-FOAIE"]];
    const result = await readSpreadsheetGrid(workbookBuffer([AOA, second]));
    expect(JSON.stringify(result.rows)).not.toContain("DIN-A-DOUA-FOAIE");
  });

  it.each(FORMATS)("prima foaie goală și a doua cu date: eroare (%s)", async (format) => {
    const file = workbookBuffer([[], AOA], format);
    expect(await codeOf(readSpreadsheetGrid(file))).toBe("STOCK_REPORT_FILE_EMPTY");
  });

  it.each(FORMATS)("foaie complet goală (%s)", async (format) => {
    expect(await codeOf(readSpreadsheetGrid(workbookBuffer([[]], format)))).toBe(
      "STOCK_REPORT_FILE_EMPTY",
    );
  });

  it("calculează amprenta SHA-256 a fișierului și nu modifică octeții primiți", async () => {
    const file = book();
    const before = Buffer.from(file);
    const result = await readSpreadsheetGrid(file);
    expect(result.fileHash).toBe(createHash("sha256").update(before).digest("hex"));
    expect(result.byteLength).toBe(before.length);
    expect(file.equals(before)).toBe(true);
  });

  it("acceptă și un ArrayBuffer", async () => {
    const file = book();
    const copy = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
    expect((await readSpreadsheetGrid(copy as ArrayBuffer)).rows).toHaveLength(2);
  });
});

describe("readSpreadsheetGrid: celule ciudate", () => {
  it.each(FORMATS)("numerele vin exacte, nu din formatul afișat (%s)", async (format) => {
    expect((await readCell(format, "B2", { t: "n", v: 2.348, z: "0.00" }))?.text).toBe("2.348");
    expect((await readCell(format, "B2", { t: "n", v: 12, z: "0000" }))?.text).toBe("12");
    for (const [value, text] of [
      [0.5, "0.5"],
      [-3, "-3"],
      [0, "0"],
      [1234567.0625, "1234567.0625"],
    ] as const) {
      expect((await readCell(format, "B2", { t: "n", v: value }))?.text).toBe(text);
    }
  });

  it("zgomotul de virgulă mobilă și numerele uriașe rămân text exact", async () => {
    expect((await readCell("xlsx", "B2", { t: "n", v: 0.1 + 0.2 }))?.text).toBe(
      "0.30000000000000004",
    );
    expect((await readCell("xlsx", "B2", { t: "n", v: 1e21 }))?.text).toBe("1e+21");
  });

  it.each(FORMATS)("text tăiat; doar spații = celulă goală (%s)", async (format) => {
    expect((await readCell(format, "B2", { t: "s", v: " 12,5 " }))?.text).toBe("12,5");
    expect((await readCell(format, "B2", { t: "s", v: "   " }))?.text).toBeNull();
  });

  it.each(FORMATS)("boolean sau eroare de celulă: text, nu număr (%s)", async (format) => {
    expect((await readCell(format, "B2", { t: "b", v: true }))?.text).toBe("TRUE");
    expect((await readCell(format, "B2", { t: "e", v: 42 }))?.text).toBe("#N/A");
  });

  it.each(FORMATS)("o dată e dată, nu numărul serial (%s)", async (format) => {
    const out = await readCell(format, "B2", { t: "n", v: 46323, z: "dd.mm.yyyy" });
    expect(out?.text).toBeNull();
    expect(out?.date).toMatchObject({ year: 2026, month: 10 });
  });

  it.each(FORMATS)("codul numeric își păstrează zerourile din format (%s)", async (format) => {
    expect((await readCell(format, "A2", { t: "n", v: 123, z: "00000" }))?.display).toBe("00123");
    expect((await readCell(format, "A2", { t: "n", v: 123 }))?.display).toBe("123");
    expect((await readCell(format, "A2", { t: "s", v: "  000456 " }))?.display).toBe("000456");
  });

  it("text care începe cu «=» sau «@» rămâne text, nu se evaluează", async () => {
    const evil = "=cmd|' /C calc'!A0";
    expect((await readCell("xlsx", "A2", { t: "s", v: evil }))?.text).toBe(evil);
    expect((await readCell("xlsx", "C2", { t: "s", v: "@SUM(1+1)" }))?.text).toBe("@SUM(1+1)");
  });

  it("formula nu se evaluează și nu se citește: contează doar valoarea păstrată", async () => {
    const file = workbookBuffer([AOA], "xlsx", (sheet) => {
      setCell(sheet, "B2", { t: "n", v: 5, f: "2+3+SECRET_FORMULA" });
    });
    const result = await readSpreadsheetGrid(file);
    expect(result.rows[1]?.cells[1]?.text).toBe("5");
    expect(JSON.stringify(result)).not.toContain("SECRET_FORMULA");
  });

  it("formulă fără valoare păstrată: nu se calculează", async () => {
    const out = await readCell("xlsx", "B2", { t: "n", f: "A1+1" } as never);
    expect(out?.text).not.toBe("1");
  });
});

describe("readSpreadsheetGrid: fișiere prea mari sau suspecte", () => {
  const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

  it("peste 5 MB: respins înainte de orice citire", async () => {
    expect(STOCK_REPORT_MAX_BYTES).toBe(5 * 1024 * 1024);
    const big = Buffer.concat([ZIP, Buffer.alloc(STOCK_REPORT_MAX_BYTES + 1 - ZIP.length)]);
    expect(await codeOf(readSpreadsheetGrid(big))).toBe("STOCK_REPORT_FILE_TOO_LARGE");
  });

  it("exact 5 MB nu e «prea mare» (e respins pentru alt motiv: nu e un registru valid)", async () => {
    const edge = Buffer.concat([OLE, Buffer.alloc(STOCK_REPORT_MAX_BYTES - OLE.length)]);
    expect(await codeOf(readSpreadsheetGrid(edge))).not.toBe("STOCK_REPORT_FILE_TOO_LARGE");
  });

  it("fișier gol sau prea scurt: nu e Excel", async () => {
    expect(await codeOf(readSpreadsheetGrid(Buffer.alloc(0)))).toBe(
      "STOCK_REPORT_FILE_NOT_SPREADSHEET",
    );
    expect(await codeOf(readSpreadsheetGrid(Buffer.from([0x50, 0x4b])))).toBe(
      "STOCK_REPORT_FILE_NOT_SPREADSHEET",
    );
  });

  it.each([
    ["CSV", "Cod;Cantitate\nA-1;3\n"],
    ["HTML", "<html><body><table><tr><td>Cod</td></tr></table></body></html>"],
    ["XML (SpreadsheetML)", '<?xml version="1.0"?><Workbook/>'],
    ["PDF", "%PDF-1.7\n1 0 obj\n"],
    ["text oarecare", "Acesta nu este un registru de calcul."],
  ])("%s redenumit .xls: respins, deși SheetJS l-ar citi", async (_name, text) => {
    expect(await codeOf(readSpreadsheetGrid(Buffer.from(text)))).toBe(
      "STOCK_REPORT_FILE_NOT_SPREADSHEET",
    );
  });

  it.each(["xlsb", "ods"] as const)("arhivă ZIP care nu e .xlsx (%s): respinsă", async (type) => {
    const file = workbookBuffer([AOA], type);
    expect(file.subarray(0, 4).equals(ZIP)).toBe(true);
    expect(await codeOf(readSpreadsheetGrid(file))).toBe("STOCK_REPORT_FILE_NOT_SPREADSHEET");
  });

  it("ZIP trunchiat (fără sfârșitul arhivei): nu e un registru valid", async () => {
    const file = book();
    const cut = file.subarray(0, Math.floor(file.length / 2));
    expect(await codeOf(readSpreadsheetGrid(cut))).toBe("STOCK_REPORT_FILE_NOT_SPREADSHEET");
  });

  it(".xls trunchiat: eroare de fișier, nu rezultat parțial", async () => {
    const file = book("xls");
    const cut = file.subarray(0, Math.floor(file.length / 3));
    const code = await codeOf(readSpreadsheetGrid(cut));
    expect(code).toMatch(/^STOCK_REPORT_FILE_/);
  });

  it("arhivă .xlsx care declară conținut uriaș (bombă ZIP): respinsă fără decomprimare", async () => {
    const file = book();
    const bomb = Buffer.from(file);
    let patched = 0;
    for (let i = 0; i + 46 < bomb.length; i += 1) {
      if (bomb.readUInt32LE(i) === 0x02014b50) {
        bomb.writeUInt32LE(0x7fffffff, i + 24);
        patched += 1;
      }
    }
    expect(patched).toBeGreaterThan(0);
    expect(await codeOf(readSpreadsheetGrid(bomb))).toBe("STOCK_REPORT_FILE_UNSAFE");
  });

  it("arhivă cu prea multe intrări: respinsă", async () => {
    const file = Buffer.from(book());
    const eocd = file.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    expect(eocd).toBeGreaterThan(0);
    file.writeUInt16LE(60_000, eocd + 8);
    file.writeUInt16LE(60_000, eocd + 10);
    expect(await codeOf(readSpreadsheetGrid(file))).toBe("STOCK_REPORT_FILE_UNSAFE");
  });

  it("arhivă ZIP64 (poziția directorului nu încape în 32 de biți): respinsă", async () => {
    const file = Buffer.from(book());
    const eocd = file.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    file.writeUInt32LE(0xffffffff, eocd + 16);
    expect(await codeOf(readSpreadsheetGrid(file))).toBe("STOCK_REPORT_FILE_UNSAFE");
  });

  it("arhivă cu intrări criptate: respinsă", async () => {
    const file = Buffer.from(book());
    for (let i = 0; i + 46 < file.length; i += 1) {
      if (file.readUInt32LE(i) === 0x02014b50)
        file.writeUInt16LE(file.readUInt16LE(i + 8) | 1, i + 8);
    }
    expect(await codeOf(readSpreadsheetGrid(file))).toBe("STOCK_REPORT_FILE_UNSAFE");
  });

  it("registru protejat cu parolă: mesaj dedicat", async () => {
    const cfb = XLSX.CFB.utils.cfb_new();
    XLSX.CFB.utils.cfb_add(cfb, "EncryptionInfo", Buffer.from([4, 0, 4, 0, 0x40, 0, 0, 0]));
    XLSX.CFB.utils.cfb_add(cfb, "EncryptedPackage", Buffer.alloc(64));
    const file = XLSX.CFB.write(cfb, { type: "buffer" }) as Buffer;
    expect(await codeOf(readSpreadsheetGrid(file))).toBe("STOCK_REPORT_FILE_PASSWORD");
  });

  it("foaia are mai multe rânduri decât limita: respinsă", async () => {
    const limit = STOCK_REPORT_MAX_SHEET_ROWS;
    const data = (count: number): unknown[][] => [
      ["Cod", "Cantitate"],
      ...Array.from({ length: count - 1 }, (_, i) => [`C${i}`, 1]),
    ];
    const ok = await readSpreadsheetGrid(workbookBuffer([data(limit)]));
    expect(ok.rows).toHaveLength(limit);
    expect(await codeOf(readSpreadsheetGrid(workbookBuffer([data(limit + 1)])))).toBe(
      "STOCK_REPORT_FILE_TOO_MANY_ROWS",
    );
  }, 60_000);
});
