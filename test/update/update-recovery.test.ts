/** update.sh pe docker fals (Faza 19), partea 2: revenirea la fiecare eșec și la fiecare întrerupere. */
import { describe, it } from "vitest";
import {
  fresh,
  backupFailScenario,
  migrateFailScenario,
  healthFailScenario,
  upNewFailScenario,
  loadFailScenario,
  rollbackFailScenario,
  oldCannotRestartScenario,
  INTERRUPT_POINTS,
  interruptScenario,
  expectAll,
  TIMEOUT,
} from "./update-scenarios";

describe("update.sh: revenirea", () => {
  it.each(["pg_dump", "storage_tar"])(
    "copia eșuează la «%s»: nimic modificat, versiunea veche repornește",
    { timeout: TIMEOUT },
    (point) => {
      expectAll(backupFailScenario(point)(fresh()));
    },
  );

  it(
    "încărcarea imaginilor eșuează: revenire fără restaurare (baza nu s-a atins)",
    { timeout: TIMEOUT },
    () => {
      expectAll(loadFailScenario(fresh()));
    },
  );
  it(
    "migrarea eșuează la jumătate: revenire completă cu restaurarea copiei",
    { timeout: TIMEOUT },
    () => {
      expectAll(migrateFailScenario(fresh()));
    },
  );
  it(
    "sănătatea eșuează după migrare: revenire completă cu restaurarea copiei",
    { timeout: TIMEOUT },
    () => {
      expectAll(healthFailScenario(fresh()));
    },
  );
  it(
    "pornirea versiunii noi eșuează: revenire completă cu restaurarea copiei",
    { timeout: TIMEOUT },
    () => {
      expectAll(upNewFailScenario(fresh()));
    },
  );
  it("revenirea însăși eșuează: ieșire 3, cu locul copiei", { timeout: TIMEOUT }, () => {
    expectAll(rollbackFailScenario(fresh()));
    expectAll(oldCannotRestartScenario(fresh()));
  });

  it.each(INTERRUPT_POINTS)(
    "întreruperea la «%s»: stare recuperabilă, nu pe jumătate",
    { timeout: TIMEOUT },
    (point) => {
      expectAll(interruptScenario(point)(fresh()));
    },
  );
});
