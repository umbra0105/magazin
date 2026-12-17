/**
 * Registrul extensiilor (Faza 19). NU e un simplu singleton de modul: în build-ul de producție, pagina, acțiunile și
 * worker-ul pot avea copii separate ale aceluiași modul (cazurile `CarrierRuntime` și `Prisma.join`), deci starea stă pe
 * `globalThis`, sub un simbol global (`Symbol.for`), ca toate copiile să vadă același registru. Verificările de erori se
 * fac după cod stabil, nu după `instanceof` (vezi `ExtensionRuntimeError.code`).
 */
import type { CoreRange } from "@ecom/config";
import type {
  ExtensionEventName,
  ExtensionEventPayload,
  ExtensionFilterName,
  ExtensionFilterValue,
} from "./hook-points";

export const REGISTRY_KEY: unique symbol = Symbol.for("ecom.extensions.registry.v1");

export type DisableCode =
  | "manifest_invalid"
  | "name_mismatch"
  | "incompatible"
  | "path_unsafe"
  | "entry_unsafe"
  | "load_error"
  | "load_timeout"
  | "no_register"
  | "register_error"
  | "register_timeout"
  | "undeclared_hook"
  | "duplicate"
  | "runtime_failures";

export interface LoadedExtension {
  name: string;
  version: string;
  description: string;
  core: CoreRange;
  events: ExtensionEventName[];
  filters: ExtensionFilterName[];
}

export interface DisabledExtension {
  name: string;
  code: DisableCode;
  /** Motivul pe înțelesul operatorului; fără stack trace și fără valori din date. */
  reason: string;
}

export interface LoadReport {
  /** `none`: fără folder sau folder gol; `safe`: mod sigur (nu s-a citit nimic); `active`: extensii citite. */
  mode: "none" | "safe" | "active";
  dir: string | null;
  loadedAt: string;
  coreVersion: string;
  loaded: LoadedExtension[];
  disabled: DisabledExtension[];
  /** Extensiile de interfață (la construirea imaginii): doar numele fișierelor găsite, pentru ecranul «Extensii». */
  ui: { overrides: string[]; blocks: string[] };
}

export type EventHandler<E extends ExtensionEventName = ExtensionEventName> = (
  payload: ExtensionEventPayload<E>,
) => unknown;
export type FilterFn<F extends ExtensionFilterName = ExtensionFilterName> = (
  value: ExtensionFilterValue<F>,
) => unknown;

export interface EventRegistration {
  extension: string;
  name: ExtensionEventName;
  handler: EventHandler;
}

export interface FilterRegistration {
  extension: string;
  name: ExtensionFilterName;
  fn: FilterFn;
}

export interface RuntimeHealth {
  failures: number;
  disabledReason: string | null;
}

interface RegistryState {
  report: LoadReport | null;
  events: EventRegistration[];
  filters: FilterRegistration[];
  health: Map<string, RuntimeHealth>;
}

function emptyState(): RegistryState {
  return { report: null, events: [], filters: [], health: new Map() };
}

export function extensionsState(): RegistryState {
  const holder = globalThis as unknown as Record<symbol, RegistryState | undefined>;
  let state = holder[REGISTRY_KEY];
  if (!state) {
    state = emptyState();
    holder[REGISTRY_KEY] = state;
  }
  return state;
}

/** Înlocuiește TOT registrul cu rezultatul unei încărcări (nu se adună peste o încărcare anterioară). */
export function installExtensions(
  report: LoadReport,
  hooks: { events: EventRegistration[]; filters: FilterRegistration[] },
): void {
  const state = extensionsState();
  state.report = report;
  state.events = [...hooks.events];
  state.filters = [...hooks.filters];
  state.health = new Map();
}

export function resetExtensionsForTests(): void {
  const holder = globalThis as unknown as Record<symbol, RegistryState | undefined>;
  delete holder[REGISTRY_KEY];
}

/** Copii: cine primește lista nu poate schimba registrul. Extensiile oprite la rulare nu mai apar. */
export function eventHandlers(name: ExtensionEventName): EventRegistration[] {
  const state = extensionsState();
  return state.events.filter(
    (entry) => entry.name === name && !state.health.get(entry.extension)?.disabledReason,
  );
}

export function filterEntries(name: ExtensionFilterName): FilterRegistration[] {
  const state = extensionsState();
  return state.filters.filter(
    (entry) => entry.name === name && !state.health.get(entry.extension)?.disabledReason,
  );
}

/** Numărul de extensii cu cel puțin un handler sau filtru înregistrat (rapid, pentru a nu face nimic fără extensii). */
export function hasAnyExtension(): boolean {
  const state = extensionsState();
  return state.events.length > 0 || state.filters.length > 0;
}

/** Eroare de rulare a unei extensii: recunoscută după `code`, nu după clasă. */
export class ExtensionRuntimeError extends Error {
  readonly code: "EXTENSION_TIMEOUT" | "EXTENSION_FAILED";
  constructor(code: "EXTENSION_TIMEOUT" | "EXTENSION_FAILED", message: string) {
    super(message);
    this.name = "ExtensionRuntimeError";
    this.code = code;
  }
}

export function isExtensionRuntimeError(error: unknown): error is { code: string } {
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { code?: unknown }).code === "string" &&
    ((error as { code: string }).code === "EXTENSION_TIMEOUT" ||
      (error as { code: string }).code === "EXTENSION_FAILED")
  );
}

/** Numărul de căderi la rând după care o extensie se oprește (în acest proces) până la repornire. */
export const MAX_CONSECUTIVE_FAILURES = 5;

export function recordRuntimeResult(extension: string, ok: boolean): void {
  const state = extensionsState();
  const health = state.health.get(extension) ?? { failures: 0, disabledReason: null };
  if (ok) {
    health.failures = 0;
  } else {
    health.failures += 1;
    if (health.failures >= MAX_CONSECUTIVE_FAILURES && !health.disabledReason) {
      health.disabledReason = `oprită după ${MAX_CONSECUTIVE_FAILURES} erori sau depășiri de timp la rând`;
    }
  }
  state.health.set(extension, health);
}
