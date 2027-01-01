import { existsSync, readFileSync } from "node:fs";

import { describe, expect, test } from "vitest";

import { classify, parseClassification } from "../../scripts/proba-vps/classification";
import { parseDocsList, parseLocalList, type ListStep } from "../../scripts/proba-vps/lists";
import { CARDS, REASONS } from "../../scripts/proba-vps/manual";
import { probes } from "../../scripts/proba-vps/probes/index";

const list = parseClassification(readFileSync("scripts/proba-vps/lista-pasi.txt", "utf8"));
const docs = parseDocsList(readFileSync("docs/VERIFICARI.md", "utf8"));
// Lista locală a proprietarului nu este în depozit: se verifică doar pe calculatorul unde există.
const LOCAL = "local-data/verificari-toate-fazele.txt";
const local = existsSync(LOCAL) ? parseLocalList(readFileSync(LOCAL, "utf8")) : [];

function covered(source: "T" | "V", steps: ListStep[]) {
  const mine = list.sections.filter((section) => section.source === source);
  for (const section of mine) {
    const own = steps.filter((step) => step.section === section.title);
    expect(own.length, `secțiune dispărută din listă: ${section.title}`).toBeGreaterThan(0);
    for (const rule of list.rules.get(section.alias) ?? []) {
      if (rule.positions === "*") continue;
      for (const position of rule.positions)
        expect(position, `poziție peste capăt în ${section.title}`).toBeLessThanOrEqual(own.length);
    }
  }
  const titles = new Set(mine.map((section) => section.title));
  const result = classify(
    steps.filter((step) => titles.has(step.section)),
    list,
  );
  const unclassified = result.filter((step) => step.cls === null);
  expect(unclassified.map((step) => `${step.section} #${step.position}`)).toEqual([]);
  for (const step of result) {
    if (step.cls?.kind === "M") expect(CARDS[step.cls.card], step.cls.card).toBeDefined();
    if (step.cls?.kind === "A" && step.cls.rest !== null)
      expect(CARDS[step.cls.rest], step.cls.rest).toBeDefined();
    if (step.cls?.kind === "N") expect(REASONS[step.cls.reason], step.cls.reason).toBeDefined();
  }
}

describe("clasificarea pașilor de verificare", () => {
  test("fiecare pas din docs/VERIFICARI.md (secțiunile listate) are o clasă și un motiv scris", () => {
    covered("V", docs);
  });

  test.skipIf(local.length === 0)("fiecare pas din lista locală are o clasă", () => {
    covered("T", local);
  });

  test("secțiunea mini-fazei este listată", () => {
    expect(list.sections.some((s) => s.source === "V" && s.title.includes("`proba-vps`"))).toBe(
      true,
    );
  });

  test("fiecare probă numită în listă există în rulator, iar curățarea rulează ultima", () => {
    const implemented = new Set(probes.map((probe) => probe.id));
    const named = [...list.rules.values()]
      .flat()
      .filter((rule) => rule.kind === "A")
      .flatMap((rule) => (rule.value.split("~")[0] ?? "").split("+"));
    expect([...new Set(named)].filter((id) => !implemented.has(id))).toEqual([]);
    expect(probes.at(-1)?.id).toBe("curatare");
    // o probă depinde doar de probe care rulează înaintea ei
    for (const [index, probe] of probes.entries())
      for (const need of probe.needs ?? [])
        expect(
          probes.findIndex((other) => other.id === need),
          `${probe.id} → ${need}`,
        ).toBeLessThan(index);
  });

  test("o secțiune nouă, neclasificată, nu dispare: rămâne fără clasă", () => {
    const [step] = classify(
      [
        {
          source: "V",
          section: "Faza nouă",
          position: 1,
          label: "1",
          text: "pas",
        },
      ],
      list,
    );
    expect(step?.cls).toBeNull();
  });

  test("două reguli pe același pas sunt refuzate", () => {
    const double = parseClassification("@x V S\n1-2 M card\n2 M alt\n");
    const steps: ListStep[] = [{ source: "V", section: "S", position: 2, label: "2", text: "p" }];
    expect(() => classify(steps, double)).toThrow(/două reguli/);
  });

  test("o dublură preia clasa pasului original și spune de unde", () => {
    const parsed = parseClassification("@a V A\n1 A sonda\n@b T B\n1 D a:1\n");
    const [step] = classify(
      [{ source: "T", section: "B", position: 1, label: "1", text: "p" }],
      parsed,
    );
    expect(step?.cls).toEqual({ kind: "A", probes: ["sonda"], rest: null });
    expect(step?.duplicateOf).toBe("V|A|1");
  });
});
