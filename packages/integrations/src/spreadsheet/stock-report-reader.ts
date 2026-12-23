import { createHash } from "node:crypto";
import { IntegrationError } from "@ecom/shared";
import type { CellObject, WorkBook, WorkSheet } from "xlsx";

/**
 * Cititorul de registre de calcul (.xls sau .xlsx) al importurilor din fișier: din octeții fișierului scoate prima foaie ca
 * grilă de celule, fără să știe nimic despre structura ei (astăzi: importul prețurilor de achiziție, NIR). Numele
 * `STOCK_REPORT_*` vin de la primul lui folosit și rămân, ca nume interne.
 *
 * Singurul loc din proiect care importă parserul (`xlsx`, SheetJS 0.20.3, arhiva din `vendor/` verificată cu hash; vezi
 * testul de arhitectură `spreadsheet-parser`). Parserul rulează DOAR pe server, pe octeți primiți (nu citește căi), cu
 * restricțiile aprobate: fișier de cel mult 5 MB, doar prima foaie, fără formule și fără stiluri, cel mult 20.000 de
 * rânduri. Înainte de parser, fișierul trece prin trei verificări proprii: tipul real (nu extensia: SheetJS ar citi și
 * CSV, HTML sau XML), structura arhivei ZIP (intrări, mărime decomprimată, criptare) și dimensiunea.
 *
 * Reguli de citire:
 * - fiecare celulă dă valoarea EXACTĂ ca text (numerele nu sunt rotunjite de formatul afișat; nimic nu trece prin `float`)
 *   și, separat, textul pentru coduri (un cod numeric își păstrează zerourile din formatul celulei);
 * - formulele nu se calculează și nu se citesc: contează doar valoarea păstrată în celulă; un text care începe cu «=» este
 *   tot text;
 * - mesajele de eroare nu conțin valori din fișier.
 */

export const STOCK_REPORT_MAX_BYTES = 5 * 1024 * 1024;
export const STOCK_REPORT_MAX_SHEET_ROWS = 20_000;

const ZIP_MAX_ENTRIES = 2_000;
const ZIP_MAX_UNCOMPRESSED_BYTES = 64 * 1024 * 1024;

export type StockReportFileErrorCode =
  | "STOCK_REPORT_FILE_TOO_LARGE"
  | "STOCK_REPORT_FILE_NOT_SPREADSHEET"
  | "STOCK_REPORT_FILE_UNSAFE"
  | "STOCK_REPORT_FILE_PASSWORD"
  | "STOCK_REPORT_FILE_UNREADABLE"
  | "STOCK_REPORT_FILE_EMPTY"
  | "STOCK_REPORT_FILE_TOO_MANY_ROWS";

function fail(code: StockReportFileErrorCode, message: string, details?: unknown): never {
  throw new IntegrationError(code, message, details);
}

// ───────────────────────── tipul fișierului și structura arhivei ─────────────────────────

const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
const NOT_SPREADSHEET = "Fișierul nu este un registru Excel (.xls sau .xlsx).";

const startsWith = (bytes: Uint8Array, magic: readonly number[]): boolean =>
  bytes.length >= magic.length && magic.every((value, index) => bytes[index] === value);

/**
 * Verifică arhiva .xlsx din directorul ei central, FĂRĂ să decomprime nimic: intrările și mărimea declarată după
 * decomprimare sunt limitate (bombă ZIP), intrările criptate și ZIP64 se resping, iar arhiva trebuie să conțină
 * `xl/workbook.xml` (un .docx, .ods sau .xlsb nu trece drept registru).
 */
function inspectXlsxArchive(bytes: Uint8Array): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Sfârșitul arhivei (EOCD): semnătura 0x06054b50, în ultimii 22 + 65535 de octeți.
  let eocd = -1;
  const lowest = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= lowest; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) fail("STOCK_REPORT_FILE_NOT_SPREADSHEET", NOT_SPREADSHEET);

  const entries = view.getUint16(eocd + 10, true);
  const directorySize = view.getUint32(eocd + 12, true);
  const directoryOffset = view.getUint32(eocd + 16, true);
  const unsafe = (): never =>
    fail(
      "STOCK_REPORT_FILE_UNSAFE",
      "Fișierul .xlsx are o structură neobișnuită (arhivă cu prea multe părți, cu conținut disproporționat sau protejată) și nu a fost citit.",
    );
  if (entries === 0xffff || directoryOffset === 0xffffffff || directorySize === 0xffffffff) {
    unsafe();
  }
  if (entries > ZIP_MAX_ENTRIES) unsafe();
  if (directoryOffset + directorySize > eocd)
    fail("STOCK_REPORT_FILE_NOT_SPREADSHEET", NOT_SPREADSHEET);

  const decoder = new TextDecoder("utf-8");
  let position = directoryOffset;
  let declaredTotal = 0;
  let hasWorkbook = false;
  for (let index = 0; index < entries; index += 1) {
    if (position + 46 > eocd || view.getUint32(position, true) !== 0x02014b50) {
      fail("STOCK_REPORT_FILE_NOT_SPREADSHEET", NOT_SPREADSHEET);
    }
    const flags = view.getUint16(position + 8, true);
    const declaredSize = view.getUint32(position + 24, true);
    const nameLength = view.getUint16(position + 28, true);
    const extraLength = view.getUint16(position + 30, true);
    const commentLength = view.getUint16(position + 32, true);
    if (flags % 2 === 1) unsafe();
    declaredTotal += declaredSize;
    if (declaredTotal > ZIP_MAX_UNCOMPRESSED_BYTES) unsafe();
    const nameStart = position + 46;
    if (nameStart + nameLength > eocd) fail("STOCK_REPORT_FILE_NOT_SPREADSHEET", NOT_SPREADSHEET);
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    if (name === "xl/workbook.xml") hasWorkbook = true;
    position = nameStart + nameLength + extraLength + commentLength;
  }
  if (!hasWorkbook) fail("STOCK_REPORT_FILE_NOT_SPREADSHEET", NOT_SPREADSHEET);
}

// ───────────────────────── celule → text ─────────────────────────

interface FormatLibrary {
  is_date(format: string): boolean;
  parse_date_code(value: number): { y: number; m: number; d: number } | null;
}

/** Celulă numerică cu format de dată (formatele ciudate, pe care SheetJS nu le înțelege, nu sunt date). */
function isDateCell(cell: CellObject, formats: FormatLibrary): boolean {
  if (cell.t !== "n" || typeof cell.z !== "string") return false;
  try {
    return formats.is_date(cell.z);
  } catch {
    return false;
  }
}

const two = (value: number): string => String(value).padStart(2, "0");

function cleaned(text: string): string | null {
  const trimmed = text.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Textul unei celule. `keepZeros`: o celulă numerică de cod/gestiune/unitate cu format de felul «00000» își păstrează
 * zerourile din față (textul afișat), cât timp afișarea e doar cifre și are aceeași valoare. Cantitatea nu trece pe aici
 * cu `keepZeros`: ea e mereu valoarea exactă a celulei.
 */
function cellText(
  cell: CellObject | undefined,
  formats: FormatLibrary,
  keepZeros: boolean,
): string | null {
  if (!cell) return null;
  switch (cell.t) {
    case "z":
      return null;
    case "s":
      return typeof cell.v === "string" ? cleaned(cell.v) : null;
    case "b":
      return cell.v === true ? "TRUE" : cell.v === false ? "FALSE" : (cell.w ?? "FALSE");
    case "e":
      return cleaned(cell.w ?? "#EROARE") ?? "#EROARE";
    case "d":
      return cleaned(cell.w ?? String(cell.v ?? ""));
    case "n": {
      if (typeof cell.v !== "number") return null;
      const exact = String(cell.v);
      if (isDateCell(cell, formats)) {
        // O dată în locul unui număr: text zz.ll.aaaa (nu numărul serial), ca apelantul să o poată respinge.
        const code = formats.parse_date_code(cell.v);
        return code ? `${two(code.d)}.${two(code.m)}.${code.y}` : exact;
      }
      if (keepZeros && typeof cell.w === "string" && /^\d+$/.test(cell.w)) {
        if (cell.w.replace(/^0+(?=\d)/, "") === exact) return cell.w;
      }
      return exact;
    }
    default:
      return null;
  }
}

// ───────────────────────── grila primei foi ─────────────────────────

/** O celulă a grilei: textul exact, textul pentru coduri (păstrează zerourile din față) și data, dacă celula e o dată calendaristică. */
export interface SpreadsheetCell {
  /** Valoarea exactă a celulei ca text (numerele ca text zecimal, fără rotunjirea formatului); `null` = celulă goală. */
  text: string | null;
  /** Ca `text`, dar o celulă numerică de cod cu format de felul «00000» își păstrează zerourile din față. */
  display: string | null;
  /** Celulă numerică cu format de dată: ziua, luna, anul. Un text nu e niciodată interpretat ca dată aici. */
  date: { year: number; month: number; day: number } | null;
}

export interface SpreadsheetRow {
  /** Numărul rândului în foaie, ca în Excel (de la 1). */
  rowNumber: number;
  cells: SpreadsheetCell[];
}

export interface SpreadsheetGrid {
  format: "xls" | "xlsx";
  /** SHA-256 (hex) al octeților fișierului. */
  fileHash: string;
  byteLength: number;
  rows: SpreadsheetRow[];
}

/**
 * Prima foaie a unui registru .xls sau .xlsx ca grilă de celule, cu verificările și restricțiile din antetul modulului. Folosit
 * de importul prețurilor NIR, care își scrie propriile mesaje pentru codurile `STOCK_REPORT_FILE_*`.
 */
export async function readSpreadsheetGrid(
  input: Uint8Array | ArrayBuffer,
): Promise<SpreadsheetGrid> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength > STOCK_REPORT_MAX_BYTES) {
    fail("STOCK_REPORT_FILE_TOO_LARGE", "Fișierul depășește mărimea maximă permisă.", {
      maxBytes: STOCK_REPORT_MAX_BYTES,
    });
  }
  let format: "xls" | "xlsx";
  if (startsWith(bytes, OLE_MAGIC)) {
    format = "xls";
  } else if (startsWith(bytes, ZIP_MAGIC)) {
    format = "xlsx";
    inspectXlsxArchive(bytes);
  } else {
    fail("STOCK_REPORT_FILE_NOT_SPREADSHEET", NOT_SPREADSHEET);
  }

  const XLSX = await import("xlsx");
  const formats = XLSX.SSF as FormatLibrary;
  let workbook: WorkBook;
  try {
    workbook = XLSX.read(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), {
      type: "buffer",
      cellFormula: false,
      cellStyles: false,
      cellHTML: false,
      cellNF: true,
      cellText: true,
      cellDates: false,
      dense: true,
      sheets: 0,
      sheetRows: STOCK_REPORT_MAX_SHEET_ROWS + 1,
    });
  } catch (error) {
    if (error instanceof Error && /password/i.test(error.message)) {
      fail("STOCK_REPORT_FILE_PASSWORD", "Fișierul este protejat cu parolă.");
    }
    return fail("STOCK_REPORT_FILE_UNREADABLE", "Fișierul nu a putut fi citit.");
  }

  const sheetName = workbook.SheetNames[0];
  const sheet: WorkSheet | undefined =
    sheetName === undefined ? undefined : workbook.Sheets[sheetName];
  const cells: Array<Array<CellObject | undefined>> = sheet?.["!data"] ?? [];
  if (cells.length > STOCK_REPORT_MAX_SHEET_ROWS) {
    fail("STOCK_REPORT_FILE_TOO_MANY_ROWS", "Prima foaie are prea multe rânduri.", {
      maxRows: STOCK_REPORT_MAX_SHEET_ROWS,
    });
  }
  const rows: SpreadsheetRow[] = cells.map((row, index) => ({
    rowNumber: index + 1,
    cells: (row ?? []).map((cell): SpreadsheetCell => {
      let date: SpreadsheetCell["date"] = null;
      if (cell && typeof cell.v === "number" && isDateCell(cell, formats)) {
        const code = formats.parse_date_code(cell.v);
        if (code) date = { year: code.y, month: code.m, day: code.d };
      }
      // o dată nu se transformă în text aici: apelantul decide
      return {
        text: date ? null : cellText(cell, formats, false),
        display: date ? null : cellText(cell, formats, true),
        date,
      };
    }),
  }));
  if (!rows.some((row) => row.cells.some((cell) => cell.text !== null || cell.date !== null))) {
    fail("STOCK_REPORT_FILE_EMPTY", "Prima foaie a fișierului este goală.");
  }
  return {
    format,
    fileHash: createHash("sha256").update(bytes).digest("hex"),
    byteLength: bytes.byteLength,
    rows,
  };
}
