import { createHash } from "node:crypto";
import { IntegrationError, type ApiRateBucket, type ApiRateLimiter } from "@ecom/shared";
import {
  callInvoiceProvider,
  isRecord,
  safeSnippet,
  type FetchLike,
  type InvoiceCall,
} from "./http";
import { createMemoryOblioLimiter } from "./oblio-limiter";

/**
 * Singurul drum spre API-ul Oblio (facturare și stoc): token OAuth ținut doar în memorie, cât e valabil; limitele de apeluri din
 * documentație, printr-un singur limitator; erori tipate, FĂRĂ chei, token sau date de client în mesaje. ÎNCĂ NETESTAT CU UN CONT
 * REAL (`docs/OBLIO-API.md`).
 */
export const OBLIO_BASE_URL = "https://www.oblio.eu/api";
const OBLIO_HOST = "www.oblio.eu";

/** Cât așteaptă o cerere eliberarea unui loc; peste, se întoarce «prea multe cereri» (coada reîncearcă mai târziu). */
const MAX_LIMIT_WAIT_MS = 10_000;
/** Tokenul se reînnoiește cu puțin înainte de expirare. */
const TOKEN_MARGIN_MS = 60_000;

export interface OblioAccount {
  email: string;
  apiKey: string;
}

export interface OblioClientOptions {
  account: OblioAccount;
  limiter?: ApiRateLimiter;
  fetch?: FetchLike;
  baseUrl?: string;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  /** Cât se poate aștepta limita (lucrătorul de stoc poate aștepta mai mult decât o emitere). */
  maxWaitMs?: number;
}

export interface OblioRequest {
  method: "GET" | "POST" | "PUT";
  path: string;
  bucket: ApiRateBucket;
  query?: Record<string, string>;
  json?: unknown;
  form?: Record<string, string>;
  /** Valori care nu au voie să apară într-un mesaj de eroare (datele clientului). */
  redact?: readonly string[];
}

const tokens = new Map<string, { value: string; expiresAt: number }>();
const fallbackLimiter = createMemoryOblioLimiter();

/** Doar pentru teste. */
export function clearOblioTokens(): void {
  tokens.clear();
}

const digest = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 24);

/** Un link primit de la Oblio se folosește doar dacă duce, prin HTTPS, chiar la Oblio. */
export function isOblioLink(link: unknown): link is string {
  if (typeof link !== "string") return false;
  try {
    const url = new URL(link);
    return url.protocol === "https:" && url.hostname === OBLIO_HOST && url.username === "";
  } catch {
    return false;
  }
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Scoate din mesajul furnizorului valorile date, orice adresă de email și orice șir lung de cifre. */
export function redactOblioMessage(message: string, values: readonly string[]): string {
  const words = values.flatMap((value) => [
    value,
    ...value.split(/\s+/).filter((w) => w.length >= 4),
  ]);
  let text = message;
  for (const value of words
    .filter((v) => v.trim().length >= 3)
    .sort((a, b) => b.length - a.length)) {
    text = text.replace(new RegExp(escapeRegExp(value.trim()), "gi"), "…");
  }
  return safeSnippet(text.replace(/\S+@\S+/g, "…").replace(/\d{6,}/g, "…"), 180);
}

const RATE_LIMIT_TEXT = /limit|prea multe|too many/i;

export class OblioClient {
  private readonly base: string;
  private readonly limiter: ApiRateLimiter;

  constructor(private readonly options: OblioClientOptions) {
    this.base = options.baseUrl ?? OBLIO_BASE_URL;
    this.limiter = options.limiter ?? fallbackLimiter;
  }

  private nowMs(): number {
    return (this.options.now?.() ?? new Date()).getTime();
  }

  private get accountKey(): string {
    return digest(this.options.account.email.trim().toLowerCase());
  }

  private get tokenKey(): string {
    const { email, apiKey } = this.options.account;
    return digest(`${email}\u0000${apiKey}`);
  }

  private async waitForSlot(bucket: ApiRateBucket): Promise<void> {
    const sleep =
      this.options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
    let budget = this.options.maxWaitMs ?? MAX_LIMIT_WAIT_MS;
    for (;;) {
      const wait = await this.limiter.take(this.accountKey, bucket);
      if (wait <= 0) return;
      if (wait > budget) {
        throw new IntegrationError(
          "INVOICE_RATE_LIMITED",
          "Limita de apeluri Oblio e atinsă: se reia mai târziu",
        );
      }
      budget -= wait;
      await sleep(wait);
    }
  }

  /** Token nou. O cădere aici înseamnă că nimic n-a fost trimis pentru document: sigur de reîncercat. */
  private async token(): Promise<{ value: string; cached: boolean }> {
    const found = tokens.get(this.tokenKey);
    if (found && found.expiresAt > this.nowMs()) return { value: found.value, cached: true };
    await this.waitForSlot("other");
    const { email, apiKey } = this.options.account;
    let call: InvoiceCall;
    try {
      call = await callInvoiceProvider(this.options.fetch, `${this.base}/authorize/token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: new URLSearchParams({ client_id: email, client_secret: apiKey }).toString(),
      });
    } catch {
      throw new IntegrationError("INVOICE_PROVIDER_UNREACHABLE", "Oblio nu poate fi contactat");
    }
    if (call.status === 400 || call.status === 401 || call.status === 403) {
      throw new IntegrationError(
        "INVOICE_AUTH_FAILED",
        "Oblio a refuzat autentificarea: verifică emailul contului și cheia API",
      );
    }
    if (call.status === 429) {
      throw new IntegrationError("INVOICE_RATE_LIMITED", "Oblio: prea multe cereri");
    }
    const body = isRecord(call.json) ? call.json : {};
    const value = body["access_token"];
    if (!call.ok || typeof value !== "string" || value === "") {
      throw new IntegrationError(
        "INVOICE_PROVIDER_UNREACHABLE",
        "Oblio nu a dat un token de acces",
      );
    }
    const seconds = Number(body["expires_in"]);
    const lifetime = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
    tokens.set(this.tokenKey, { value, expiresAt: this.nowMs() + lifetime - TOKEN_MARGIN_MS });
    return { value, cached: false };
  }

  /** Întoarce `data` dintr-un răspuns de succes; orice altceva e o eroare tipată. */
  async request(input: OblioRequest): Promise<unknown> {
    for (let attempt = 0; ; attempt += 1) {
      const token = await this.token();
      await this.waitForSlot(input.bucket);
      const query = input.query ? `?${new URLSearchParams(input.query).toString()}` : "";
      const call = await callInvoiceProvider(
        this.options.fetch,
        `${this.base}${input.path}${query}`,
        {
          method: input.method,
          headers: {
            Authorization: `Bearer ${token.value}`,
            Accept: "application/json",
            ...(input.json !== undefined ? { "Content-Type": "application/json" } : {}),
            ...(input.form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
          },
          ...(input.json !== undefined ? { body: JSON.stringify(input.json) } : {}),
          ...(input.form ? { body: new URLSearchParams(input.form).toString() } : {}),
        },
      );
      const body = isRecord(call.json) ? call.json : null;
      const status = call.ok && body ? Number(body["status"]) : call.status;
      if (call.ok && body && status === 200) return body["data"];
      if (status === 401 || status === 403) {
        tokens.delete(this.tokenKey);
        // cererea respinsă la autentificare nu a făcut nimic: un token nou și încă o încercare
        if (token.cached && attempt === 0) continue;
        throw new IntegrationError("INVOICE_AUTH_FAILED", "Oblio a refuzat autentificarea");
      }
      this.refuse(status, body, input, token.value);
    }
  }

  private refuse(
    status: number,
    body: Record<string, unknown> | null,
    input: OblioRequest,
    token: string,
  ): never {
    const message = typeof body?.["statusMessage"] === "string" ? body["statusMessage"] : "";
    if (status === 429 || (status === 400 && RATE_LIMIT_TEXT.test(message))) {
      throw new IntegrationError("INVOICE_RATE_LIMITED", "Oblio: prea multe cereri");
    }
    if (status >= 400 && status < 500 && body) {
      const reason = redactOblioMessage(message, [
        this.options.account.email,
        this.options.account.apiKey,
        token,
        ...(input.redact ?? []),
      ]);
      throw new IntegrationError(
        "INVOICE_REJECTED",
        reason ? `Oblio a refuzat cererea: ${reason}` : "Oblio a refuzat cererea",
      );
    }
    throw new IntegrationError("INVOICE_BAD_RESPONSE", "Răspuns neașteptat de la Oblio");
  }
}
