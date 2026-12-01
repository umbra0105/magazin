/**
 * `true` când textul de căutat seamănă cu un cod de voucher întreg (sau cu o bucată mare din el): grupuri de câte 4
 * despărțite prin liniuță sau spațiu cu cel puțin o cifră ori cu 4 grupuri, sau un șir lung de litere și cifre amestecate.
 * Un asemenea text nu se pune în adresa paginii. Emailurile și numele trec.
 */
export function looksLikeVoucherCode(text: string): boolean {
  const value = text.trim();
  if (value === "" || value.includes("@") || value.includes(".")) return false;
  const groups = value.split(/[-\s]+/);
  const compact = groups.join("");
  if (!/^[A-Za-z0-9]+$/.test(compact)) return false;
  const grouped = groups.length >= 2 && groups.slice(-2).every((group) => group.length === 4);
  if (grouped && (/\d/.test(compact) || groups.length >= 4)) return true;
  return compact.length >= 12 && /\d/.test(compact) && /[A-Za-z]/.test(compact);
}
