/**
 * Fazele modului autonom și modul fiecăreia (docs/20 §3). O fază care nu e în tabel nu trece de poartă: nu se presupune «A».
 *  - A: autonom, fără aprobare la îmbinare;
 *  - B: autonom cu poartă umană (aprobare în `docs/AUTONOM-APROBARI.md`);
 *  - C: cu punct de control (aprobare, ca la B).
 */
export type Mode = "A" | "B" | "C";

export const PHASE_MODES: Readonly<Record<string, Mode>> = {
  "redesign-final": "A",
  "redesign-finisaje": "A",
  "15d": "A",
  "11": "A",
  "12": "A",
  "14": "A",
  "16a": "A",
  "16b": "A",
  "16c": "A",
  "20a": "A",
  "20b": "A",
  "poarta-draft": "A",
  "ci-joburi": "A",
  "ci-e2e-paralel": "A",
  "e2e-curatare-comenzi": "A",
  "storno-total": "A",
  "prisma-join-tema": "A",
  "ridicare-incasare": "A",
  "card-adauga-in-cos": "A",
  "ci-instalare-browser": "A",
  "ci-memorie": "A",
  curieri: "A",
  "corectie-19": "A",
  "actualizare-next": "A",
  "ci-limita-integrare": "A",
  woot: "A",
  reparatii: "A",
  "alerta-copie": "A",
  "ghid-instalare": "A",
  "verificare-completa": "A",
  "reparatii-2": "A",
  "despre-pachet": "A",
  "functii-optionale": "A",
  lucrari: "A",
  "tema-piatra-apa": "A",
  "admin-temelie": "A",
  "admin-panou-comenzi": "A",
  "admin-ecrane": "A",
  "editor-pagini": "A",
  "editor-magazin": "A",
  "corectie-texte": "A",
  "finisaje-a": "A",
  "finisaje-b": "A",
  "finisaje-c": "A",
  "finisaje-d": "A",
  "finisaje-e": "A",
  "exemplu-neutru": "A",
  "neutru-oferte": "A",
  "copii-si-email": "A",
  "proba-vps": "A",
  "reparatii-proba": "A",
  "8": "B",
  "9": "B",
  "10": "B",
  "13": "B",
  "14b": "B",
  "14c": "B",
  "15": "B",
  "15b": "B",
  "15c": "B",
  "16d": "B",
  "utilizatori-roluri": "B",
  "17a": "B",
  "17b": "A",
  "17c": "A",
  "17d": "A",
  "18a": "B",
  "18b": "C",
  "18c": "B",
  "18d": "A",
  "19": "B",
  "20c": "B",
  oblio: "B",
  "cerinte-legale": "B",
  "6": "C",
  "7": "C",
  "21": "C",
  "22": "C",
};

/** Identificatorul intră în nume de ramură, de etichete și în comenzi `git`/`gh`: doar litere mici, cifre, «-» și «.». */
const PHASE_ID = /^[a-z0-9][a-z0-9.-]{0,30}$/;

export function isValidPhaseId(phase: string): boolean {
  return PHASE_ID.test(phase);
}

export function modeOf(phase: string): Mode | null {
  return Object.prototype.hasOwnProperty.call(PHASE_MODES, phase)
    ? (PHASE_MODES[phase] ?? null)
    : null;
}

/** Ramura de fază: `faza-N`, iar redesignul își păstrează numele (`redesign-final`). */
export function branchOf(phase: string): string {
  return phase.startsWith("redesign-") ? phase : `faza-${phase}`;
}

export function tagsOf(phase: string): { pre: string; done: string } {
  return { pre: `pre-faza-${phase}`, done: `faza-${phase}-completa` };
}
