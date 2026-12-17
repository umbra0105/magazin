/** update.sh pe docker fals (Faza 19), partea 1: succes, --dry-run, --check, refuzuri și regulile statice. */
import { describe, expect, it } from "vitest";
import {
  fresh,
  successScenario,
  dryRunScenario,
  downgradeScenario,
  sameScenario,
  majorScenario,
  majorAllowedScenario,
  diskScenario,
  badArchiveScenario,
  checkScenario,
  expectAll,
  TIMEOUT,
} from "./update-scenarios";

describe("update.sh: pe docker fals", () => {
  it(
    "succes: versiune nouă, imagini marcate, copie, ordine corectă, .env și extensiile neatinse",
    { timeout: TIMEOUT },
    () => {
      expectAll(successScenario(fresh()));
    },
  );

  it("--dry-run nu modifică nimic", { timeout: TIMEOUT }, () => {
    expectAll(dryRunScenario(fresh()));
  });

  it("--check doar înregistrează versiunea disponibilă", { timeout: TIMEOUT }, () => {
    expectAll(checkScenario(fresh()));
  });

  it("refuză retrogradarea", { timeout: TIMEOUT }, () => expectAll(downgradeScenario(fresh())));
  it("refuză aceeași versiune", { timeout: TIMEOUT }, () => expectAll(sameScenario(fresh())));
  it("refuză saltul major fără --allow-major și îl acceptă cu el", { timeout: TIMEOUT }, () => {
    expectAll(majorScenario(fresh()));
    expectAll(majorAllowedScenario(fresh()));
  });
  it("refuză la disc plin", { timeout: TIMEOUT }, () => expectAll(diskScenario(fresh())));
  it(
    "refuză o arhivă lipsă, coruptă, cu fișiere în plus sau cu sumă greșită, fără nicio modificare",
    { timeout: TIMEOUT },
    () => {
      expectAll(badArchiveScenario(fresh()));
    },
  );
});

describe("update.sh: reguli statice", () => {
  const text = () => fresh().readScript("update.sh");

  it("nu face apeluri de rețea și nu construiește imagini", () => {
    const script = text().replace(/^\s*#.*$/gm, "");
    expect(script).not.toMatch(/(?<![\p{L}\w])(curl|wget|nc|ncat|ssh|scp|rsync|git)(?![\p{L}\w])/u);
    expect(script).not.toMatch(/docker\s+(pull|push|login|build)|compose\s+(pull|push|build)/);
  });

  it("nu scrie în .env, extensions/ sau storage și nu șterge nimic în afară de folderul temporar", () => {
    const script = text().replace(/^\s*#.*$/gm, "");
    expect(script).not.toMatch(/>>?\s*"?\$\{?ENV_FILE/);
    expect(script).not.toMatch(/extensions_dir|EXT_DIR|\/app\/storage/);
    expect(script).not.toMatch(/\bfind\b[^\n]*-delete|\bdocker\s+volume|\bdown\b|\s-v\b/);
    const removals = script.match(/\brm\s+-[a-zA-Z]*\s+[^\n]*/g) ?? [];
    expect(removals).toEqual(['rm -rf "$WORK"']);
  });

  it("revenirea folosește --keep-env și --no-extensions (nu rescrie .env și nu atinge extensiile)", () => {
    expect(text()).toMatch(/restore\.sh"[^\n]*--keep-env --no-extensions --yes/);
  });

  it("nu folosește `set +e` și nu are parole în argumente", () => {
    const script = text();
    expect(script).not.toMatch(/set \+e/);
    expect(script).not.toMatch(/PASSWORD|APP_KEY=/);
  });
});
