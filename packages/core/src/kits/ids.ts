/** Cheile kiturilor de aspect și ale seturilor de texte. Fișier fără alte importuri: îl citește și registrul setărilor. */
export const KIT_IDS = ["services-shop"] as const;
export type KitId = (typeof KIT_IDS)[number];

export const KIT_TEXT_IDS = ["neutral", "pool-sauna"] as const;
export type KitTextsId = (typeof KIT_TEXT_IDS)[number];
