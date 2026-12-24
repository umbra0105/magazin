import { describe, expect, it } from "vitest";
import { analyze, clientModules } from "../support/client-graph";

/**
 * Codul din browser nu importă barrel-urile pachetelor de server: trag module Node (`node:async_hooks`, baza de date) și
 * build-ul de producție pică, deși typecheck-ul trece. Se folosesc subcăile (`@ecom/shared/plural`) sau doar tipuri.
 */
const SERVER_ONLY = new Set([
  "@ecom/shared",
  "@ecom/core",
  "@ecom/db",
  "@ecom/jobs",
  "@ecom/integrations",
]);

describe("pachetul din browser", () => {
  it("analiza vede importurile care rămân, nu pe cele doar de tipuri", () => {
    const info = analyze(
      '"use client";\nimport a from "./a";\nimport type { B } from "./b";\nimport { type C } from "./c";\nimport { d, type E } from "./d";\nexport * from "./f";\nvoid import("./g");\n',
    );
    expect(info.directive).toBe("client");
    expect(info.imports).toEqual(["./a", "./d", "./f", "./g"]);
  });

  it(
    "niciun modul din browser nu importă barrel-ul unui pachet de server",
    { timeout: 60_000 },
    () => {
      const modules = clientModules(["."]);
      expect(modules.size).toBeGreaterThan(150);
      const offenders = [...modules.values()].flatMap((module) =>
        module.packages
          .filter((name) => SERVER_ONLY.has(name))
          .map((name) => `${module.chain} → ${name}`),
      );
      expect(offenders).toEqual([]);
    },
  );
});
