import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadExtensions } from "./loader";
import { eventHandlers, extensionsState, filterEntries, resetExtensionsForTests } from "./registry";

let root: string;
let outside: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "ext-root-"));
  outside = mkdtempSync(join(tmpdir(), "ext-out-"));
});
afterEach(() => {
  resetExtensionsForTests();
  rmSync(root, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

interface Spec {
  manifest?: Record<string, unknown> | string;
  entry?: string;
  code?: string;
  extraFiles?: Record<string, string>;
}

const VALID_CODE = `export default function register(api) {
  api.on("order.placed", () => {});
}
`;

function manifestFor(name: string, overrides: Record<string, unknown> = {}) {
  return {
    name,
    version: "1.0.0",
    core: { min: "0.1.0" },
    entry: "index.mjs",
    hooks: { events: ["order.placed"], filters: [] },
    ...overrides,
  };
}

function writeExtension(name: string, spec: Spec = {}): string {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  const manifest = spec.manifest ?? manifestFor(name);
  writeFileSync(
    join(dir, "extension.json"),
    typeof manifest === "string" ? manifest : JSON.stringify(manifest),
  );
  const entry = spec.entry ?? "index.mjs";
  if (spec.code !== null) writeFileSync(join(dir, entry), spec.code ?? VALID_CODE);
  for (const [path, content] of Object.entries(spec.extraFiles ?? {})) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

const load = (options: Partial<Parameters<typeof loadExtensions>[0]> = {}) =>
  loadExtensions({ dir: root, coreVersion: "0.1.0", registerTimeoutMs: 500, ...options });

function reasonOf(report: Awaited<ReturnType<typeof load>>, name: string) {
  return report.disabled.find((entry) => entry.name === name);
}

describe("încărcarea la pornire", () => {
  it("fără folder: nicio extensie, mod «none», aplicația pornește", async () => {
    const report = await load({ dir: join(root, "nu-exista") });
    expect(report.mode).toBe("none");
    expect(report.loaded).toEqual([]);
    expect(report.disabled).toEqual([]);
    expect(eventHandlers("order.placed")).toEqual([]);
  });

  it("fără cale configurată: «none»", async () => {
    const report = await load({ dir: null });
    expect(report.mode).toBe("none");
  });

  it("folder gol: identic cu lipsa folderului", async () => {
    const report = await load();
    expect(report.mode).toBe("none");
    expect(report.loaded).toEqual([]);
  });

  it("o extensie validă se încarcă și hook-urile ei apar în registru", async () => {
    writeExtension("salut");
    const report = await load();
    expect(report.mode).toBe("active");
    expect(report.loaded).toEqual([
      expect.objectContaining({ name: "salut", version: "1.0.0", events: ["order.placed"] }),
    ]);
    expect(eventHandlers("order.placed").map((e) => e.extension)).toEqual(["salut"]);
    expect(extensionsState().report?.loaded).toHaveLength(1);
  });

  it("filtrele declarate se înregistrează", async () => {
    writeExtension("slogan", {
      manifest: manifestFor("slogan", { hooks: { events: [], filters: ["storefront.tagline"] } }),
      code: `export default (api) => { api.filter("storefront.tagline", (v) => ({ text: v.text + "!" })); };`,
    });
    await load();
    expect(filterEntries("storefront.tagline")).toHaveLength(1);
  });

  it("folderele rezervate pentru interfață și fișierele ascunse nu sunt extensii", async () => {
    mkdirSync(join(root, "overrides"));
    writeFileSync(join(root, "overrides", "ProductCard.tsx"), "export default 1;");
    mkdirSync(join(root, "blocks"));
    mkdirSync(join(root, ".git"));
    writeFileSync(join(root, "README.md"), "x");
    const report = await load();
    expect(report.disabled).toEqual([]);
    expect(report.ui.overrides).toEqual(["ProductCard.tsx"]);
    expect(report.mode).toBe("none");
  });

  it("modul sigur nu citește nimic, chiar dacă folderul are extensii valide", async () => {
    writeExtension("salut");
    const report = await load({ safeMode: true });
    expect(report.mode).toBe("safe");
    expect(report.loaded).toEqual([]);
    expect(eventHandlers("order.placed")).toEqual([]);
  });

  it("o a doua încărcare înlocuiește prima", async () => {
    writeExtension("salut");
    await load();
    rmSync(join(root, "salut"), { recursive: true });
    await load();
    expect(eventHandlers("order.placed")).toEqual([]);
  });

  it("extensiile se încarcă în ordinea alfabetică a numelor", async () => {
    writeExtension("b-ext");
    writeExtension("a-ext");
    const report = await load();
    expect(report.loaded.map((e) => e.name)).toEqual(["a-ext", "b-ext"]);
  });
});

describe("o extensie stricată se dezactivează, restul merg", () => {
  it.each([
    ["JSON invalid", { manifest: "{nu e json" }, "manifest_invalid"],
    ["manifest fără nume", { manifest: { version: "1.0.0" } }, "manifest_invalid"],
    ["versiune invalidă", { manifest: manifestFor("x", { version: "unu" }) }, "manifest_invalid"],
    ["câmp necunoscut", { manifest: manifestFor("x", { admin: true }) }, "manifest_invalid"],
    [
      "hook inexistent în manifest",
      { manifest: manifestFor("x", { hooks: { events: ["price.calculate"], filters: [] } }) },
      "manifest_invalid",
    ],
    [
      "filtru de preț declarat",
      { manifest: manifestFor("x", { hooks: { events: [], filters: ["price.calculate"] } }) },
      "manifest_invalid",
    ],
    ["intrare cu ..", { manifest: manifestFor("x", { entry: "../out.mjs" }) }, "manifest_invalid"],
    [
      "intrare absolută",
      { manifest: manifestFor("x", { entry: "/etc/x.mjs" }) },
      "manifest_invalid",
    ],
    [
      "intrare cu bară inversă",
      { manifest: manifestFor("x", { entry: "a\\b.mjs" }) },
      "manifest_invalid",
    ],
    [
      "intrare fără .mjs/.js",
      { manifest: manifestFor("x", { entry: "index.ts" }) },
      "manifest_invalid",
    ],
    ["nume diferit de folder", { manifest: manifestFor("altceva") }, "name_mismatch"],
    [
      "core incompatibil (prea nou)",
      { manifest: manifestFor("x", { core: { min: "9.0.0" } }) },
      "incompatible",
    ],
    [
      "core incompatibil (maxim depășit)",
      { manifest: manifestFor("x", { core: { min: "0.1.0", max: "0.1.0" } }) },
      "incompatible",
    ],
  ])("%s", async (_label, spec, code) => {
    writeExtension("x", spec as Spec);
    writeExtension("ok");
    const report = await load();
    expect(reasonOf(report, "x")?.code).toBe(code);
    expect(report.loaded.map((e) => e.name)).toEqual(["ok"]);
  });

  it("fișierul de intrare lipsește", async () => {
    writeExtension("x", { code: null as unknown as string });
    const report = await load();
    expect(reasonOf(report, "x")?.code).toBe("entry_unsafe");
  });

  it("codul aruncă la încărcare", async () => {
    writeExtension("x", { code: `throw new Error("la incarcare");` });
    writeExtension("ok");
    const report = await load();
    expect(reasonOf(report, "x")?.code).toBe("load_error");
    expect(report.loaded.map((e) => e.name)).toEqual(["ok"]);
  });

  it("codul are o eroare de sintaxă", async () => {
    writeExtension("x", { code: `export default function (` });
    const report = await load();
    expect(reasonOf(report, "x")?.code).toBe("load_error");
  });

  it("modulul nu exportă o funcție de înregistrare", async () => {
    writeExtension("x", { code: `export const altceva = 1;` });
    const report = await load();
    expect(reasonOf(report, "x")?.code).toBe("no_register");
  });

  it("funcția de înregistrare aruncă: nimic din ce a înregistrat înainte nu rămâne", async () => {
    writeExtension("x", {
      code: `export default (api) => { api.on("order.placed", () => {}); throw new Error("nu"); };`,
    });
    const report = await load();
    expect(reasonOf(report, "x")?.code).toBe("register_error");
    expect(eventHandlers("order.placed")).toEqual([]);
  });

  it("funcția de înregistrare agață: dezactivată la timp limită", async () => {
    writeExtension("x", { code: `export default () => new Promise(() => {});` });
    const report = await load();
    expect(reasonOf(report, "x")?.code).toBe("register_timeout");
  });

  it("un hook nedeclarat în manifest dezactivează TOATĂ extensia", async () => {
    writeExtension("x", {
      code: `export default (api) => { api.on("order.placed", () => {}); api.on("order.paid", () => {}); };`,
    });
    const report = await load();
    expect(reasonOf(report, "x")?.code).toBe("undeclared_hook");
    expect(eventHandlers("order.placed")).toEqual([]);
    expect(eventHandlers("order.paid")).toEqual([]);
  });

  it("un hook inexistent cerut de cod (price.calculate) nu se poate înregistra", async () => {
    writeExtension("x", {
      code: `export default (api) => { api.filter("price.calculate", (v) => v); };`,
    });
    const report = await load();
    expect(reasonOf(report, "x")?.code).toBe("undeclared_hook");
  });

  it("mesajul de motiv nu conține stack trace", async () => {
    writeExtension("x", { code: `throw new Error("la incarcare");` });
    const report = await load();
    const reason = reasonOf(report, "x")?.reason ?? "";
    expect(reason).not.toMatch(/\n\s+at /);
    expect(reason.length).toBeLessThanOrEqual(300);
  });
});

describe("protecții de cale", () => {
  it("un folder de extensie care e legătură spre afară nu se citește", async () => {
    const real = join(outside, "evil");
    mkdirSync(real);
    writeFileSync(join(real, "extension.json"), JSON.stringify(manifestFor("evil")));
    writeFileSync(join(real, "index.mjs"), VALID_CODE);
    symlinkSync(real, join(root, "evil"), "junction");
    const report = await load();
    expect(reasonOf(report, "evil")?.code).toBe("path_unsafe");
    expect(report.loaded).toEqual([]);
  });

  it("o legătură în interiorul extensiei spre afară nu se urmează", async () => {
    writeFileSync(join(outside, "index.mjs"), VALID_CODE);
    const dir = writeExtension("x", {
      manifest: manifestFor("x", { entry: "lib/index.mjs" }),
      code: null as unknown as string,
    });
    symlinkSync(outside, join(dir, "lib"), "junction");
    const report = await load();
    expect(reasonOf(report, "x")?.code).toBe("entry_unsafe");
    expect(report.loaded).toEqual([]);
  });

  it("fișierul manifest nu poate fi o legătură", async () => {
    const dir = join(root, "x");
    mkdirSync(dir);
    writeFileSync(join(outside, "extension.json"), JSON.stringify(manifestFor("x")));
    try {
      symlinkSync(join(outside, "extension.json"), join(dir, "extension.json"), "file");
    } catch (error) {
      // Windows fără drept de legături simbolice pentru fișiere: cazul se verifică pe Linux (CI)
      if ((error as { code?: string }).code === "EPERM") return;
      throw error;
    }
    writeFileSync(join(dir, "index.mjs"), VALID_CODE);
    const report = await load();
    expect(reasonOf(report, "x")?.code).toMatch(/path_unsafe|manifest_invalid/);
    expect(report.loaded).toEqual([]);
  });

  it("un nume de folder neacceptat (majuscule, spații, puncte) se raportează, nu se încarcă", async () => {
    mkdirSync(join(root, "Nume Rau"));
    const report = await load();
    expect(reasonOf(report, "Nume Rau")?.code).toBe("manifest_invalid");
  });

  it("un manifest uriaș se refuză fără să fie citit întreg", async () => {
    writeExtension("x", { manifest: JSON.stringify({ name: "x", pad: "a".repeat(200_000) }) });
    const report = await load();
    expect(reasonOf(report, "x")?.code).toBe("manifest_invalid");
  });
});

describe("hook-uri duplicate între extensii", () => {
  it("două extensii pot asculta același eveniment; ambele rulează", async () => {
    writeExtension("a-ext");
    writeExtension("b-ext");
    await load();
    expect(eventHandlers("order.placed").map((e) => e.extension)).toEqual(["a-ext", "b-ext"]);
  });
});
