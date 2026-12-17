/** Mutanții lui update.sh (Faza 19): fiecare linie de siguranță scoasă trebuie să strice o afirmație. */
import { describe, expect, it } from "vitest";
import { fresh, failedClaims, TIMEOUT, MUTANTS } from "./update-scenarios";

describe("update.sh: mutanți (fiecare linie de siguranță scoasă strică o afirmație)", () => {
  it.each(MUTANTS.map((mutant) => [mutant.name, mutant] as const))(
    "%s",
    { timeout: TIMEOUT },
    (_name, mutant) => {
      const world = fresh((text) => {
        expect(
          text.split(mutant.from).length - 1,
          `ancora mutantului: ${mutant.from.slice(0, 50)}`,
        ).toBe(1);
        const first = text.replace(mutant.from, () => mutant.to);
        if (!mutant.also) return first;
        expect(
          first.split(mutant.also.from).length - 1,
          `a doua ancoră a mutantului: ${mutant.also.from.slice(0, 50)}`,
        ).toBe(1);
        return first.replace(mutant.also.from, () => (mutant.also as { to: string }).to);
      });
      expect(failedClaims(mutant.scenario(world)).length).toBeGreaterThan(0);
    },
  );

  it("sunt cel puțin 8 mutanți pe ramurile de siguranță", () => {
    expect(MUTANTS.length).toBeGreaterThanOrEqual(8);
  });
});
