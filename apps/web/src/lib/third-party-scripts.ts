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

/**
 * Ce trebuie făcut după alegerea de acum, știind ce rulează deja: scripturile de oprit (acord retras) sau, dacă nu e
 * niciunul, cele de pornit. Cu ceva de oprit pagina se reîncarcă, deci nu se mai pornește nimic în ea.
 */
export function planScripts<T extends ThirdPartyScript>(
  scripts: readonly T[],
  started: ReadonlySet<string>,
  choices: ConsentChoices | null,
): { stop: string[]; start: T[] } {
  const allowed = new Set(allowedScripts(scripts, choices).map((script) => script.id));
  const stop = scripts
    .filter((script) => started.has(script.id) && !allowed.has(script.id))
    .map((script) => script.id);
  if (stop.length > 0) return { stop, start: [] };
  return {
    stop,
    start: scripts.filter((script) => allowed.has(script.id) && !started.has(script.id)),
  };
}

/** ID-ul de măsurare GA4: aceeași formă strictă ca în setare (intră într-o adresă de script, deci nimic altceva nu trece). */
export const GA4_MEASUREMENT_ID = /^G-[A-Z0-9]{8,12}$/;

/**
 * Cele două scripturi Google Analytics 4 (Faza 17d), în ordinea în care le pornește poarta consimțământului: biblioteca, apoi
 * configurarea. Categoria «analytics»: nu pornesc fără acordul pentru ea și se opresc la retragere (pagina se reîncarcă fără ele).
 * Configurarea oprește tot ce identifică persoana sau face reclame: fără `page_view` automat (paginile se trimit din aplicație,
 * fără parametri de adresă și fără jetoane), fără Google Signals, fără personalizarea reclamelor, fără `user_id`. ID invalid:
 * niciun script.
 */
export function googleAnalyticsScripts(measurementId: string | null): ThirdPartyScript[] {
  if (measurementId === null || !GA4_MEASUREMENT_ID.test(measurementId)) return [];
  return [
    {
      id: "ga4-library",
      category: "analytics",
      src: `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`,
      google: true,
    },
    {
      id: "ga4-config",
      category: "analytics",
      code: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config",${JSON.stringify(measurementId)},{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false});`,
      google: true,
    },
  ];
}
