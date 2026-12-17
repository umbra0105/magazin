/**
 * Rularea hook-urilor (Faza 19). Două garanții, ambele testate:
 *  - **evenimentele (`on`) sunt notificări**: nu aruncă niciodată spre apelant, nu pot schimba nimic (valoarea întoarsă se
 *    ignoră), rulează izolat, cu timp limită, pe o copie înghețată a payload-ului;
 *  - **filtrele (`filter`) sunt de prezentare**: sincrone, pe o copie, cu buget de timp, iar la orice eroare, valoare nevalidă
 *    sau depășire se păstrează valoarea de dinainte.
 *
 * Timp limită NU înseamnă oprire forțată: un handler care ocupă procesul într-un ciclu sincron nu poate fi oprit dintr-un
 * proces Node; i se ignoră rezultatul, iar după `MAX_CONSECUTIVE_FAILURES` căderi la rând extensia e oprită până la repornire.
 * Extensiile sunt cod de încredere al operatorului, nu un sandbox (docs/EXTENSII.md).
 */
import { getLogger } from "@ecom/shared";
import {
  EVENT_SCHEMAS,
  FILTER_SCHEMAS,
  type ExtensionEventName,
  type ExtensionEventPayload,
  type ExtensionFilterName,
  type ExtensionFilterValue,
} from "./hook-points";
import { hasSensitiveKey } from "./guard";
import {
  ExtensionRuntimeError,
  eventHandlers,
  filterEntries,
  recordRuntimeResult,
} from "./registry";

export const DEFAULT_EVENT_TIMEOUT_MS = 5_000;
export const DEFAULT_FILTER_BUDGET_MS = 50;

export type HandlerOutcome = "ok" | "error" | "timeout";

export interface HandlerResult {
  extension: string;
  outcome: HandlerOutcome;
  ms: number;
}

export interface DispatchResult {
  /** Câte handlere au rulat până la capăt fără eroare. */
  delivered: number;
  /** Motivul pentru care nu s-a livrat nimic (doar `payload_invalid`), altfel `null`. */
  skipped: "payload_invalid" | null;
  results: HandlerResult[];
}

export interface DispatchOptions {
  timeoutMs?: number;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as object))
      deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}

function safeMessage(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text.slice(0, 200);
}

function withTimeout(run: () => unknown, ms: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new ExtensionRuntimeError("EXTENSION_TIMEOUT", `peste ${ms} ms`)),
      ms,
    );
    Promise.resolve()
      .then(run)
      .then(
        () => {
          clearTimeout(timer);
          resolve();
        },
        (error: unknown) => {
          clearTimeout(timer);
          reject(error instanceof Error ? error : new Error(String(error)));
        },
      );
  });
}

/**
 * Trimite o notificare tuturor handlerelor înregistrate. Nu aruncă niciodată. Se apelează DOAR după ce tranzacția care a
 * produs evenimentul s-a încheiat (în worker, dintr-un job); apelantul nu așteaptă nimic de la extensii.
 */
export async function dispatchEvent<E extends ExtensionEventName>(
  name: E,
  payload: ExtensionEventPayload<E>,
  options: DispatchOptions = {},
): Promise<DispatchResult> {
  try {
    const handlers = eventHandlers(name);
    if (handlers.length === 0) return { delivered: 0, skipped: null, results: [] };
    const parsed = EVENT_SCHEMAS[name].safeParse(payload);
    if (!parsed.success || hasSensitiveKey(payload)) {
      getLogger().error(
        { event: name },
        "notificare de extensie refuzată: payload-ul nu respectă schema (nu s-a livrat nimic)",
      );
      return { delivered: 0, skipped: "payload_invalid", results: [] };
    }
    const timeoutMs = options.timeoutMs ?? DEFAULT_EVENT_TIMEOUT_MS;
    const results = await Promise.all(
      handlers.map(async (registration): Promise<HandlerResult> => {
        const started = performance.now();
        let outcome: HandlerOutcome = "ok";
        try {
          const copy = deepFreeze(structuredClone(parsed.data));
          await withTimeout(() => registration.handler(copy as never), timeoutMs);
        } catch (error) {
          outcome =
            error instanceof ExtensionRuntimeError ||
            (error as { code?: string })?.code === "EXTENSION_TIMEOUT"
              ? "timeout"
              : "error";
          getLogger().warn(
            { extension: registration.extension, event: name, outcome, error: safeMessage(error) },
            "handler de extensie căzut (comanda și cererea nu sunt afectate)",
          );
        }
        recordRuntimeResult(registration.extension, outcome === "ok");
        return {
          extension: registration.extension,
          outcome,
          ms: Math.round(performance.now() - started),
        };
      }),
    );
    return { delivered: results.filter((r) => r.outcome === "ok").length, skipped: null, results };
  } catch (error) {
    // nimic din rularea extensiilor nu trebuie să ajungă la apelant
    getLogger().error({ event: name, error: safeMessage(error) }, "dispecerul de extensii a căzut");
    return { delivered: 0, skipped: null, results: [] };
  }
}

export interface FilterOptions {
  budgetMs?: number;
}

/**
 * Aplică filtrele unui punct de prezentare. Întoarce întotdeauna o valoare validă: cea originală (aceeași instanță) fără
 * extensii, altfel rezultatul ultimului filtru care a întors o valoare validă în buget.
 */
export function applyFilter<F extends ExtensionFilterName>(
  name: F,
  value: ExtensionFilterValue<F>,
  options: FilterOptions = {},
): ExtensionFilterValue<F> {
  let entries;
  try {
    entries = filterEntries(name);
  } catch {
    return value;
  }
  if (entries.length === 0) return value;
  const schema = FILTER_SCHEMAS[name];
  if (!schema.safeParse(value).success) return value;
  const budgetMs = options.budgetMs ?? DEFAULT_FILTER_BUDGET_MS;
  let current = value;
  for (const entry of entries) {
    const started = performance.now();
    let ok = false;
    try {
      const input = deepFreeze(structuredClone(current));
      const output: unknown = entry.fn(input as never);
      if (
        output !== null &&
        typeof output === "object" &&
        typeof (output as { then?: unknown }).then === "function"
      ) {
        // filtrele sunt sincrone: o promisiune nu se așteaptă și nu se folosește
        void Promise.resolve(output).catch(() => undefined);
        throw new ExtensionRuntimeError("EXTENSION_FAILED", "a întors o promisiune");
      }
      if (performance.now() - started > budgetMs) {
        throw new ExtensionRuntimeError("EXTENSION_TIMEOUT", `peste ${budgetMs} ms`);
      }
      const parsed = schema.safeParse(output);
      if (!parsed.success) throw new ExtensionRuntimeError("EXTENSION_FAILED", "valoare nevalidă");
      current = parsed.data as ExtensionFilterValue<F>;
      ok = true;
    } catch (error) {
      getLogger().warn(
        { extension: entry.extension, filter: name, error: safeMessage(error) },
        "filtru de extensie ignorat (rămâne valoarea de dinainte)",
      );
    }
    recordRuntimeResult(entry.extension, ok);
  }
  return current;
}
