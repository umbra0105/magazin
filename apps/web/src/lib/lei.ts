/** Lei scrise de om și bani întregi (Faza 17c): în afara componentelor de browser, ca paginile de server să le poată importa. */
/** Lei scrise de om («300» sau «300,50») în bani întregi; `null` = gol; `undefined` = nu e o sumă. */
export function leiToMinor(raw: string): number | null | undefined {
  const text = raw.trim().replace(/\s/g, "");
  if (text === "") return null;
  if (!/^\d{1,9}([.,]\d{1,2})?$/.test(text)) return undefined;
  const [whole = "0", fraction = ""] = text.replace(",", ".").split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export const minorToLei = (minor: number | null): string =>
  minor === null ? "" : (minor / 100).toFixed(2).replace(".", ",").replace(/,00$/, "");
