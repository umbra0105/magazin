/** Pașii asistentului care se salvează, în ordine. Finalizarea (contul de administrator) vine după toți. */
export const INSTALL_STEPS = [
  "requirements",
  "store",
  "company",
  "appearance",
  "email",
  "content",
] as const;

export type InstallStep = (typeof INSTALL_STEPS)[number];
