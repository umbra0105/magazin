/**
 * Încărcătorul extensiilor de comportament (Faza 19): la pornire, din folderul `extensions/` (montat doar-citire, fără
 * rebuild). O extensie are `extension.json` (manifest validat cu Zod) și un fișier de intrare care exportă o funcție de
 * înregistrare. O extensie nevalidă, incompatibilă sau care aruncă se DEZACTIVEAZĂ și se raportează; aplicația pornește
 * oricum. Fără `eval`, fără `new Function`; nimic nu se încarcă din afara folderului (vezi `paths.ts`).
 *
 * ⚠️ Extensiile sunt cod de încredere al operatorului, NU un sandbox: rulează cu drepturile procesului.
 */
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { satisfiesCoreRange } from "@ecom/config";
import { getLogger } from "@ecom/shared";
import {
  isEventName,
  isFilterName,
  type ExtensionEventName,
  type ExtensionEventPayload,
  type ExtensionFilterName,
  type ExtensionFilterValue,
} from "./hook-points";
import {
  EXTENSION_NAME_PATTERN,
  MAX_MANIFEST_BYTES,
  RESERVED_FOLDERS,
  parseManifest,
  type ExtensionManifest,
} from "./manifest";
import { UnsafePathError, lstatNoLink, resolveEntryFile } from "./paths";
import {
  installExtensions,
  type DisableCode,
  type DisabledExtension,
  type EventRegistration,
  type FilterRegistration,
  type LoadReport,
  type LoadedExtension,
} from "./registry";

export const DEFAULT_REGISTER_TIMEOUT_MS = 5_000;
const UI_LISTING_LIMIT = 50;
const UI_FILE = /\.(tsx?|jsx?)$/;

export interface LoadOptions {
  /** Folderul `extensions/` (din `EXTENSIONS_DIR`); `null` = nicio cale configurată. */
  dir: string | null;
  coreVersion: string;
  /** Modul sigur: nu se citește nimic din folder. */
  safeMode?: boolean;
  registerTimeoutMs?: number;
  now?: () => Date;
}

/** Ce primește o extensie la înregistrare: doar înregistrarea hook-urilor ei declarate și un jurnal. */
export interface ExtensionApi {
  readonly extension: { readonly name: string; readonly version: string };
  on<E extends ExtensionEventName>(
    event: E,
    handler: (payload: ExtensionEventPayload<E>) => unknown,
  ): void;
  filter<F extends ExtensionFilterName>(
    name: F,
    fn: (value: ExtensionFilterValue<F>) => ExtensionFilterValue<F>,
  ): void;
  readonly log: { info(message: string): void; warn(message: string): void };
}

class Disable extends Error {
  constructor(
    readonly disableCode: DisableCode,
    message: string,
  ) {
    super(message);
  }
}

function describeError(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return (text.split("\n")[0] ?? "").slice(0, 200);
}

function withTimeout<T>(work: Promise<T>, ms: number, code: DisableCode, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Disable(code, `${what}: peste ${ms} ms`)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

let importNonce = 0;

function importModule(url: string): Promise<Record<string, unknown>> {
  // webpackIgnore/turbopackIgnore: calea e cunoscută abia la rulare; bundler-ul nu are voie s-o rezolve la build
  return import(
    /* webpackIgnore: true */ /* turbopackIgnore: true */ `${url}?load=${(importNonce += 1)}`
  ) as Promise<Record<string, unknown>>;
}

function listUi(dir: string, folder: string): string[] {
  const path = join(dir, folder);
  if (!existsSync(path)) return [];
  try {
    if (lstatSync(path).isSymbolicLink()) return [];
    return readdirSync(path)
      .filter((name) => UI_FILE.test(name))
      .sort()
      .slice(0, UI_LISTING_LIMIT);
  } catch {
    return [];
  }
}

function readManifest(extensionDir: string): ExtensionManifest {
  const manifestPath = join(extensionDir, "extension.json");
  let stat;
  try {
    stat = lstatNoLink(manifestPath);
  } catch (error) {
    if (error instanceof UnsafePathError)
      throw new Disable("path_unsafe", "extension.json e o legătură simbolică");
    throw new Disable("manifest_invalid", "lipsește extension.json");
  }
  if (!stat.isFile()) throw new Disable("manifest_invalid", "extension.json nu e un fișier");
  if (stat.size > MAX_MANIFEST_BYTES)
    throw new Disable("manifest_invalid", "extension.json e prea mare");
  const parsed = parseManifest(readFileSync(manifestPath, "utf8"));
  if (!parsed.ok) throw new Disable("manifest_invalid", parsed.reason);
  return parsed.manifest;
}

async function loadOne(
  root: string,
  folder: string,
  coreVersion: string,
  registerTimeoutMs: number,
): Promise<{
  loaded: LoadedExtension;
  events: EventRegistration[];
  filters: FilterRegistration[];
}> {
  const extensionDir = join(root, folder);
  try {
    if (lstatSync(extensionDir).isSymbolicLink()) {
      throw new Disable("path_unsafe", "folderul extensiei e o legătură simbolică");
    }
  } catch (error) {
    if (error instanceof Disable) throw error;
    throw new Disable("path_unsafe", "folderul extensiei nu se poate citi");
  }

  const manifest = readManifest(extensionDir);
  if (manifest.name !== folder) {
    throw new Disable(
      "name_mismatch",
      `numele din manifest («${manifest.name}») diferă de numele folderului`,
    );
  }
  if (!satisfiesCoreRange(coreVersion, manifest.core)) {
    const range = manifest.core.max
      ? `${manifest.core.min} – ${manifest.core.max} (exclusiv)`
      : `de la ${manifest.core.min}`;
    throw new Disable("incompatible", `cere versiunea de core ${range}; instalată: ${coreVersion}`);
  }

  let entryReal: string;
  try {
    entryReal = resolveEntryFile(extensionDir, manifest.entry);
  } catch (error) {
    const message =
      error instanceof UnsafePathError
        ? error.message
        : "fișierul de intrare lipsește sau nu se poate citi";
    throw new Disable("entry_unsafe", message);
  }

  let module: Record<string, unknown>;
  try {
    module = await withTimeout(
      importModule(pathToFileURL(entryReal).href),
      registerTimeoutMs,
      "load_timeout",
      "încărcarea codului",
    );
  } catch (error) {
    if (error instanceof Disable) throw error;
    throw new Disable("load_error", `codul nu se încarcă: ${describeError(error)}`);
  }

  const register = typeof module["default"] === "function" ? module["default"] : module["register"];
  if (typeof register !== "function") {
    throw new Disable(
      "no_register",
      "modulul nu exportă o funcție de înregistrare (export default)",
    );
  }

  const declaredEvents = new Set<string>(manifest.hooks.events);
  const declaredFilters = new Set<string>(manifest.hooks.filters);
  const events: EventRegistration[] = [];
  const filters: FilterRegistration[] = [];
  const violations: string[] = [];
  const logger = getLogger();

  const api: ExtensionApi = Object.freeze({
    extension: Object.freeze({ name: manifest.name, version: manifest.version }),
    on(event: string, handler: unknown) {
      if (!isEventName(event) || !declaredEvents.has(event) || typeof handler !== "function") {
        violations.push(`on(${String(event).slice(0, 40)})`);
        return;
      }
      events.push({ extension: manifest.name, name: event, handler: handler as never });
    },
    filter(name: string, fn: unknown) {
      if (!isFilterName(name) || !declaredFilters.has(name) || typeof fn !== "function") {
        violations.push(`filter(${String(name).slice(0, 40)})`);
        return;
      }
      filters.push({ extension: manifest.name, name, fn: fn as never });
    },
    log: Object.freeze({
      info: (message: string) =>
        logger.info({ extension: manifest.name }, String(message).slice(0, 300)),
      warn: (message: string) =>
        logger.warn({ extension: manifest.name }, String(message).slice(0, 300)),
    }),
  }) as ExtensionApi;

  try {
    await withTimeout(
      Promise.resolve().then(() => (register as (api: ExtensionApi) => unknown)(api)),
      registerTimeoutMs,
      "register_timeout",
      "înregistrarea",
    );
  } catch (error) {
    if (error instanceof Disable) throw error;
    throw new Disable("register_error", `înregistrarea a aruncat: ${describeError(error)}`);
  }
  if (violations.length > 0) {
    throw new Disable(
      "undeclared_hook",
      `a înregistrat hook-uri nedeclarate în manifest sau inexistente: ${violations.slice(0, 5).join(", ")}`,
    );
  }

  return {
    loaded: {
      name: manifest.name,
      version: manifest.version,
      description: manifest.description,
      core: manifest.core,
      events: [...new Set(events.map((entry) => entry.name))],
      filters: [...new Set(filters.map((entry) => entry.name))],
    },
    events,
    filters,
  };
}

/** Încarcă extensiile și înlocuiește registrul. Nu aruncă niciodată: aplicația pornește și cu zero extensii. */
export async function loadExtensions(options: LoadOptions): Promise<LoadReport> {
  const now = options.now ?? (() => new Date());
  const base = {
    dir: options.dir,
    loadedAt: now().toISOString(),
    coreVersion: options.coreVersion,
    ui: { overrides: [] as string[], blocks: [] as string[] },
  };
  const finish = (
    report: LoadReport,
    hooks: { events: EventRegistration[]; filters: FilterRegistration[] } = {
      events: [],
      filters: [],
    },
  ): LoadReport => {
    installExtensions(report, hooks);
    return report;
  };

  if (options.safeMode) {
    return finish({ ...base, mode: "safe", loaded: [], disabled: [] });
  }
  const root = options.dir;
  let folders: string[] = [];
  try {
    if (root && existsSync(root)) {
      base.ui = { overrides: listUi(root, "overrides"), blocks: listUi(root, "blocks") };
      folders = readdirSync(root)
        .filter(
          (name) =>
            !name.startsWith(".") && !(RESERVED_FOLDERS as readonly string[]).includes(name),
        )
        .sort();
    }
  } catch (error) {
    getLogger().error(
      { error: describeError(error) },
      "folderul de extensii nu se poate citi; pornesc fără extensii",
    );
    return finish({ ...base, mode: "none", loaded: [], disabled: [] });
  }

  const loaded: LoadedExtension[] = [];
  const disabled: DisabledExtension[] = [];
  const events: EventRegistration[] = [];
  const filters: FilterRegistration[] = [];
  const timeout = options.registerTimeoutMs ?? DEFAULT_REGISTER_TIMEOUT_MS;

  for (const folder of folders) {
    const path = root ? join(root, folder) : folder;
    let stat;
    try {
      stat = lstatSync(path);
    } catch {
      continue;
    }
    // fișierele simple din rădăcină (README etc.) nu sunt extensii; o legătură (chiar spre fișier) se raportează
    if (!stat.isDirectory() && !stat.isSymbolicLink()) continue;
    if (!EXTENSION_NAME_PATTERN.test(folder)) {
      disabled.push({
        name: folder.slice(0, 80),
        code: "manifest_invalid",
        reason: "numele folderului nu e permis (litere mici, cifre, cratime)",
      });
      continue;
    }
    try {
      const result = await loadOne(root as string, folder, options.coreVersion, timeout);
      loaded.push(result.loaded);
      events.push(...result.events);
      filters.push(...result.filters);
    } catch (error) {
      const code: DisableCode = error instanceof Disable ? error.disableCode : "load_error";
      const reason = error instanceof Disable ? error.message : describeError(error);
      getLogger().warn({ extension: folder, code, reason }, "extensie dezactivată la încărcare");
      disabled.push({ name: folder, code, reason: reason.slice(0, 300) });
    }
  }

  const mode = loaded.length === 0 && disabled.length === 0 ? "none" : "active";
  return finish({ ...base, mode, loaded, disabled }, { events, filters });
}
