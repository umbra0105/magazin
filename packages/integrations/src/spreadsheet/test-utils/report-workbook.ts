import * as XLSX from "xlsx";

/** Registre de calcul FABRICATE pentru testele cititorului: firme, produse și valori INVENTATE. */

export type TestWorkbookFormat = "xls" | "xlsx";

/** Registru de calcul cu o foaie (și, opțional, alte foi) din matrici de celule. */
export function workbookBuffer(
  sheets: ReadonlyArray<unknown[][]>,
  format: TestWorkbookFormat | "xlsb" | "ods" = "xlsx",
  tweak?: (sheet: XLSX.WorkSheet, index: number) => void,
): Buffer {
  const workbook = XLSX.utils.book_new();
  sheets.forEach((aoa, index) => {
    const sheet = XLSX.utils.aoa_to_sheet(aoa);
    tweak?.(sheet, index);
    XLSX.utils.book_append_sheet(workbook, sheet, `Foaie${index + 1}`);
  });
  const bookType = format === "xls" ? "biff8" : format;
  return Buffer.from(XLSX.write(workbook, { type: "buffer", bookType }) as Uint8Array);
}

/** Adaugă la o celulă `ws[adresă]` un tip, o valoare și (opțional) un format numeric. */
export function setCell(
  sheet: XLSX.WorkSheet,
  address: string,
  cell: { t: "s" | "n" | "b" | "e"; v: string | number | boolean; z?: string; f?: string },
): void {
  sheet[address] = cell;
}

export { XLSX };
