/**
 * Data unei încasări de ramburs, din ziua aleasă în formular (AAAA-LL-ZZ, în ora magazinului): sfârșitul zilei UTC, dar
 * niciodată în viitor (o dată de azi nu se respinge din cauza orei). `null` = ziua nu e o dată. Aceeași regulă la virarea de la
 * curier și la ridicarea cu încasare; celelalte reguli (dată înaintea plasării) sunt în serviciu.
 */
export function collectedAtFromDay(day: string, now: Date): Date | null {
  const end = new Date(`${day}T23:59:59.000Z`);
  if (Number.isNaN(end.getTime())) return null;
  return end.getTime() > now.getTime() ? now : end;
}
