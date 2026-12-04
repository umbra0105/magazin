import type { SettingsService } from "@ecom/core";
import { isConsentGiven, type ConsentCategory, type ConsentChoices } from "./consent";

/**
 * Registrul scripturilor ALTOR FIRME (Faza 16d). Un script de la altă firmă intră în vitrină DOAR de aici: are o categorie
 * de consimțământ și o condiție din setări, iar `ConsentGate` îl pune în pagină numai după acordul pe categoria lui și îl
 * oprește la retragere. În această fază registrul e gol (măsurarea și reclamele vin în Faza 17).
 */
export interface ThirdPartyScript {
  id: string;
  category: ConsentCategory;
  /** Adresa scriptului sau textul lui: exact una dintre ele. */
  src?: string;
  code?: string;
  /** Etichetă Google: înaintea ei pleacă semnalele Consent Mode. */
  google?: boolean;
}

export interface ThirdPartyScriptDefinition extends ThirdPartyScript {
  /** Pornit din setările magazinului? Se hotărăște pe server; spre browser pleacă doar scripturile pornite. */
  isEnabled: (settings: Pick<SettingsService, "getGroup">) => Promise<boolean>;
}

export const THIRD_PARTY_SCRIPTS: readonly ThirdPartyScriptDefinition[] = [];

export async function activeScripts(
  definitions: readonly ThirdPartyScriptDefinition[],
  settings: Pick<SettingsService, "getGroup">,
): Promise<ThirdPartyScript[]> {
  const active = await Promise.all(
    definitions.map(async ({ isEnabled, ...script }) =>
      (await isEnabled(settings)) ? script : null,
    ),
  );
  return active.filter((script) => script !== null);
}

/** Scripturile care au voie acum. Fără o alegere salvată: niciunul. */
export function allowedScripts<T extends ThirdPartyScript>(
  scripts: readonly T[],
  choices: ConsentChoices | null,
): T[] {
  return scripts.filter((script) => isConsentGiven(choices, script.category));
}
