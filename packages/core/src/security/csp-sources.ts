import { BUNNY_EMBED_BASE, EUPLATESC_GATEWAY_URL, NETOPIA_BASE_URLS } from "@ecom/integrations";
import { emptyCspSources, type CspSources } from "@ecom/shared/security-headers";

/**
 * Sursele politicii de conținut, construite din configurația instalării (Faza 18a, C-20): nimic scris de mână în afara
 * adreselor furnizorilor, care vin din adaptoarele lor. Logică pură; citirea setărilor și a integrărilor o face aplicația.
 */
interface S3Location {
  endpoint: string;
  bucket: string;
  forcePathStyle: boolean;
}

export interface CspSourceInput {
  appUrl: string;
  storage: { driver: "local" } | ({ driver: "s3"; publicUrl?: string | undefined } & S3Location);
  /** Bucketul propriu pentru fișierele digitale (integrarea `s3`), dacă e configurat. */
  digitalS3: S3Location | null;
  /** Video găzduit la Bunny: configurat sau ales (videoclipurile vechi rămân acolo și după schimbarea furnizorului). */
  bunny: boolean;
  cardProvider: { code: "netopia" | "euplatesc" | "demo"; mode: "test" | "live" | "demo" } | null;
  /** Google Analytics 4 configurat ȘI activ (flag și ID de măsurare). */
  analytics: boolean;
  sentryDsn: string;
  /** Logo, favicon: pot fi adrese `https` externe. */
  brandingUrls: readonly (string | null)[];
}

const GA4 = {
  script: ["https://*.googletagmanager.com"],
  img: ["https://*.google-analytics.com", "https://*.googletagmanager.com"],
  connect: [
    "https://*.google-analytics.com",
    "https://*.analytics.google.com",
    "https://*.googletagmanager.com",
  ],
};

/** Originea unei adrese `http(s)` absolute; `null` pentru căi locale, valori goale sau nevalide. */
function originOf(value: string | null | undefined): string | null {
  if (!value || !/^https?:\/\//i.test(value)) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/** Originile unui bucket S3: endpoint-ul și, fără stil pe cale, gazda virtuală `bucket.endpoint`. */
function s3Origins(location: S3Location): string[] {
  const endpoint = originOf(location.endpoint);
  if (!endpoint) return [];
  if (location.forcePathStyle) return [endpoint];
  const url = new URL(endpoint);
  return [endpoint, `${url.protocol}//${location.bucket}.${url.host}`];
}

function cardOrigin(provider: CspSourceInput["cardProvider"]): string | null {
  if (provider?.code === "netopia") {
    return originOf(provider.mode === "live" ? NETOPIA_BASE_URLS.live : NETOPIA_BASE_URLS.test);
  }
  if (provider?.code === "euplatesc") return originOf(EUPLATESC_GATEWAY_URL);
  return null;
}

export function collectCspSources(input: CspSourceInput): CspSources {
  const sources = emptyCspSources();
  const add = (list: string[], ...values: (string | null)[]) => {
    for (const value of values) if (value && !list.includes(value)) list.push(value);
  };

  // fișierele au adrese absolute pe APP_URL; vizitatorul poate deschide magazinul și pe altă gazdă decât aceea
  const app = originOf(input.appUrl);
  add(sources.img, app);
  add(sources.media, app);

  if (input.storage.driver === "s3") {
    const bucket = s3Origins(input.storage);
    const cdn = originOf(input.storage.publicUrl);
    add(sources.img, ...bucket, cdn);
    add(sources.media, ...bucket, cdn);
    // descărcarea printr-un formular redirecționează spre linkul semnat
    add(sources.formAction, ...bucket);
  }
  if (input.digitalS3) {
    const bucket = s3Origins(input.digitalS3);
    add(sources.media, ...bucket);
    add(sources.formAction, ...bucket);
  }
  if (input.bunny) add(sources.frame, originOf(BUNNY_EMBED_BASE));
  add(sources.formAction, cardOrigin(input.cardProvider));
  if (input.analytics) {
    add(sources.script, ...GA4.script);
    add(sources.img, ...GA4.img);
    add(sources.connect, ...GA4.connect);
  }
  add(sources.connect, originOf(input.sentryDsn));
  add(sources.img, ...input.brandingUrls.map(originOf));
  return sources;
}
