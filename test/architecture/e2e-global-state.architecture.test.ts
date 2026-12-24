import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  GLOBAL_STATE_SPEC_FILES,
  globalStateSpecPattern,
  needsSingleWorker,
} from "../support/e2e-projects";

/**
 * Specurile E2E care rescriu stocul pe TOT catalogul rulează singure, după restul suitei.
 *
 * «Sincronizează acum» (și stocul DEMO) rescrie cantitățile TUTUROR produselor gestionate din depozitul implicit: orice alt
 * fișier E2E care, în paralel, verifică sau mișcă stoc ar vedea cantitățile schimbate sub el. De aceea specurile care o pornesc
 * stau într-un proiect Playwright propriu, care pornește abia după ce proiectul principal s-a terminat (`dependencies`), nu
 * printr-un timeout sau o reîncercare.
 *
 * Citește sursa ca text; `findGlobalStateViolations` e pură și testată pe intrări sintetice.
 */

const root = fileURLToPath(new URL("../../", import.meta.url));

export interface SpecFile {
  name: string;
  content: string;
}

/** Specul pornește o citire de stoc (sau stocul DEMO), care rescrie cantitățile pe tot catalogul. */
const WHOLE_CATALOG_PLAN = /data-oblio-sync|Sincronizează acum|Pornește stocul DEMO/;

export function findGlobalStateViolations(input: {
  specs: readonly SpecFile[];
  isolated: readonly string[];
  config: string;
}): string[] {
  const problems: string[] = [];
  const names = new Set(input.specs.map((spec) => spec.name));
  for (const spec of input.specs) {
    if (WHOLE_CATALOG_PLAN.test(spec.content) && !input.isolated.includes(spec.name)) {
      problems.push(
        `${spec.name}: rescrie stocul pe tot catalogul, dar nu e în GLOBAL_STATE_SPEC_FILES (ar rula în paralel cu alte specuri)`,
      );
    }
  }
  for (const name of input.isolated) {
    if (!names.has(name))
      problems.push(`${name}: e în GLOBAL_STATE_SPEC_FILES, dar fișierul nu există`);
  }
  const config = input.config;
  const projects = config.slice(config.indexOf("projects:"));
  if (!/testIgnore:\s*\[[^\]]*globalStateSpecPattern/.test(projects)) {
    problems.push(
      "playwright.config.ts: proiectul principal nu exclude `globalStateSpecPattern` (testIgnore)",
    );
  }
  if (!/testMatch:\s*globalStateSpecPattern/.test(projects)) {
    problems.push(
      "playwright.config.ts: lipsește proiectul izolat (`testMatch: globalStateSpecPattern`)",
    );
  }
  if (!/dependencies:\s*\["chromium"\]/.test(projects)) {
    problems.push(
      'playwright.config.ts: proiectul izolat nu așteaptă proiectul principal (`dependencies: ["chromium"]`)',
    );
  }
  return problems;
}

const spec = (name: string, content: string): SpecFile => ({ name, content });
const GOOD_CONFIG = [
  "projects: [",
  '  { name: "chromium", testIgnore: [/media-s3.spec.ts/, globalStateSpecPattern] },',
  '  { name: "chromium-global-state", testMatch: globalStateSpecPattern, dependencies: ["chromium"] },',
  "]",
].join("\n");

describe("specurile cu plan pe tot catalogul rulează izolat (cazuri sintetice)", () => {
  const upload = 'await page.locator("[data-oblio-sync]").click();';

  it("prinde un spec care pornește o citire de stoc și nu e în lista izolată", () => {
    const problems = findGlobalStateViolations({
      specs: [spec("nou.spec.ts", upload)],
      isolated: [],
      config: GOOD_CONFIG,
    });
    expect(problems.join("\n")).toContain("nou.spec.ts");
  });

  it("prinde și pornirea stocului DEMO", () => {
    const problems = findGlobalStateViolations({
      specs: [spec("nou.spec.ts", 'await button(page, "Pornește stocul DEMO").click();')],
      isolated: [],
      config: GOOD_CONFIG,
    });
    expect(problems).toHaveLength(1);
  });

  it("nu prinde un spec fără plan pe tot catalogul și acceptă unul izolat", () => {
    expect(
      findGlobalStateViolations({
        specs: [spec("alt.spec.ts", "await page.goto('/admin/produse');")],
        isolated: [],
        config: GOOD_CONFIG,
      }),
    ).toEqual([]);
    expect(
      findGlobalStateViolations({
        specs: [spec("stock.spec.ts", upload)],
        isolated: ["stock.spec.ts"],
        config: GOOD_CONFIG,
      }),
    ).toEqual([]);
  });

  it("prinde un fișier din listă care nu există", () => {
    const problems = findGlobalStateViolations({
      specs: [],
      isolated: ["dispărut.spec.ts"],
      config: GOOD_CONFIG,
    });
    expect(problems.join("\n")).toContain("dispărut.spec.ts");
  });

  it("prinde configurația în care proiectul principal nu exclude specurile izolate", () => {
    const config = GOOD_CONFIG.replace(", globalStateSpecPattern]", "]");
    expect(findGlobalStateViolations({ specs: [], isolated: [], config }).join("\n")).toContain(
      "testIgnore",
    );
  });

  it("prinde configurația fără proiectul izolat sau fără dependența de proiectul principal", () => {
    const withoutProject = 'projects: [{ name: "chromium", testIgnore: [globalStateSpecPattern] }]';
    expect(
      findGlobalStateViolations({ specs: [], isolated: [], config: withoutProject }).join("\n"),
    ).toContain("lipsește proiectul izolat");
    const withoutDeps = GOOD_CONFIG.replace(', dependencies: ["chromium"]', "");
    expect(
      findGlobalStateViolations({ specs: [], isolated: [], config: withoutDeps }).join("\n"),
    ).toContain("dependencies");
  });
});

describe("tiparul proiectului izolat", () => {
  it("potrivește exact fișierele din listă, pe orice separator, și nimic altceva", () => {
    for (const name of GLOBAL_STATE_SPEC_FILES) {
      expect(globalStateSpecPattern.test(`/x/e2e/${name}`)).toBe(true);
      expect(globalStateSpecPattern.test(`X:\\x\\e2e\\${name}`)).toBe(true);
    }
    expect(globalStateSpecPattern.test("/x/e2e/low-stock.spec.ts")).toBe(false);
    expect(globalStateSpecPattern.test("/x/e2e/stock.spec.ts.bak")).toBe(false);
  });
});

describe("suita E2E reală", () => {
  it("niciun spec cu plan pe tot catalogul nu rulează în paralel cu celelalte", () => {
    const dir = join(root, "e2e");
    const specs = readdirSync(dir)
      .filter((name) => name.endsWith(".spec.ts"))
      .map((name) => spec(name, readFileSync(join(dir, name), "utf8")));
    const config = readFileSync(join(root, "playwright.config.ts"), "utf8");
    expect(findGlobalStateViolations({ specs, isolated: GLOBAL_STATE_SPEC_FILES, config })).toEqual(
      [],
    );
  });
});

describe("proiectul comenzilor rulează un singur fișier odată", () => {
  /**
   * `orders-offers.spec.ts` și `loyalty.spec.ts` scriu și șterg aceleași setări de checkout (datele bancare, adresa magazinului, care
   * face să apară ridicarea ca primă variantă de livrare). În paralel, unul schimbă ce vede celălalt: la `verify:full` din
   * 2026-11-26 oferta de plată a ieșit 199,00 în loc de 224,00. Cu `workers: 1` pe proiect, fișierele rulează pe rând și local, și în CI.
   */
  const ordersProject = (config: string): string => {
    const from = config.indexOf('name: "chromium-orders"');
    return from < 0 ? "" : config.slice(from, config.indexOf("},", from));
  };
  const oneAtATime = (config: string): boolean => /^\s*workers: 1,/m.test(ordersProject(config));

  it("configurația reală limitează proiectul la un worker", () => {
    expect(oneAtATime(readFileSync(join(root, "playwright.config.ts"), "utf8"))).toBe(true);
  });

  it("mutant: fără limită (sau cu limita pe alt proiect) e prins", () => {
    expect(oneAtATime('{\n  name: "chromium-orders",\n  testMatch: x,\n},')).toBe(false);
    expect(
      oneAtATime('{\n  name: "chromium",\n  workers: 1,\n},\n{\n  name: "chromium-orders",\n},'),
    ).toBe(false);
    expect(oneAtATime('{\n  name: "chromium-orders",\n  workers: 1,\n},')).toBe(true);
  });
});

describe("proiectul cu stare globală rulează un singur fișier odată", () => {
  /**
   * `oblio-stock.spec.ts` scrie poze de stoc (citirea DEMO), iar `stock.spec.ts` verifică bannerul «neimportat / neactualizat / la zi».
   * În paralel, poza unuia apare în pagina celuilalt: pe 2026-12-23 bannerul arăta «la zi» în locul lui «neimportat».
   */
  const project = (config: string): string => {
    const from = config.indexOf('name: "chromium-global-state"');
    return from < 0 ? "" : config.slice(from, config.indexOf("},", from));
  };
  const oneAtATime = (config: string): boolean => /^\s*workers: 1,/m.test(project(config));

  it("configurația reală limitează proiectul la un worker", () => {
    expect(oneAtATime(readFileSync(join(root, "playwright.config.ts"), "utf8"))).toBe(true);
  });

  it("mutant: fără limită (sau cu limita pe alt proiect) e prins", () => {
    expect(oneAtATime('{\n  name: "chromium-global-state",\n  testMatch: x,\n},')).toBe(false);
    expect(
      oneAtATime(
        '{\n  name: "chromium-global-state",\n},\n{\n  name: "chromium-orders",\n  workers: 1,\n},',
      ),
    ).toBe(false);
    expect(oneAtATime('{\n  name: "chromium-global-state",\n  workers: 1,\n},')).toBe(true);
  });
});

/**
 * Cu `--no-deps` dispare bariera dintre proiecte: cu doi lucrători, `chromium-orders` rulează peste `chromium-global-state`,
 * unde un spec pornește mentenanța (toată vitrina răspunde 503) și altele rescriu stocul. CI, 2026-12-24: dezabonarea din
 * mementou a expirat pe pagina de mentenanță. Cu un singur lucrător, proiectele rulează pe rând, în ordinea din configurație.
 */
describe("fără dependențe, proiectele nu rulează unul peste altul", () => {
  const cli = ["node", "playwright", "test"];

  it("comanda jobului `e2e-isolated` din CI cere un singur lucrător", () => {
    const command =
      "playwright test --project=chromium-global-state --project=chromium-orders --no-deps";
    expect(needsSingleWorker(command.split(" "))).toBe(true);
  });

  it("toate proiectele sau forma «--project nume», fără dependențe: tot un singur lucrător", () => {
    expect(needsSingleWorker([...cli, "--no-deps"])).toBe(true);
    expect(
      needsSingleWorker([
        ...cli,
        "--project",
        "chromium",
        "--project",
        "chromium-orders",
        "--no-deps",
      ]),
    ).toBe(true);
  });

  it("un singur proiect sau rularea cu dependențe: nimic nu se schimbă", () => {
    expect(needsSingleWorker([...cli, "--project=chromium", "--no-deps"])).toBe(false);
    expect(needsSingleWorker([...cli, "--project", "chromium-orders", "--no-deps"])).toBe(false);
    expect(
      needsSingleWorker([...cli, "--project=chromium-global-state", "--project=chromium-orders"]),
    ).toBe(false);
    expect(needsSingleWorker(cli)).toBe(false);
  });

  it("configurația reală folosește regula", () => {
    const config = readFileSync(join(root, "playwright.config.ts"), "utf8");
    expect(config).toContain("workers: needsSingleWorker(process.argv) ? 1 :");
  });
});
