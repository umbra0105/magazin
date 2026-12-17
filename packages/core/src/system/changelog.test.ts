import { describe, expect, it } from "vitest";
import { parseChangelog } from "./changelog";

const TEXT = `# Jurnal de modificări

Text introductiv.

## [0.2.0] - 2027-01-10

### Adăugat
- Ceva nou.

## [0.1.0] - 2026-12-17

- Prima versiune.
`;

describe("parseChangelog", () => {
  it("împarte pe versiuni, cele mai noi întâi, cu data și textul", () => {
    expect(parseChangelog(TEXT)).toEqual([
      { version: "0.2.0", date: "2027-01-10", body: "### Adăugat\n- Ceva nou." },
      { version: "0.1.0", date: "2026-12-17", body: "- Prima versiune." },
    ]);
  });

  it("ordonează după versiune, nu după poziția în fișier", () => {
    const text =
      "## [0.1.0] - 2026-01-01\na\n\n## [0.10.0] - 2026-02-01\nb\n\n## [0.9.0] - 2026-03-01\nc\n";
    expect(parseChangelog(text).map((entry) => entry.version)).toEqual([
      "0.10.0",
      "0.9.0",
      "0.1.0",
    ]);
  });

  it("ignoră secțiunile cu versiune invalidă și tratează data lipsă", () => {
    const entries = parseChangelog("## [nu-e-versiune] - x\nfoo\n\n## 1.2.3\nbar\n");
    expect(entries).toEqual([{ version: "1.2.3", date: "", body: "bar" }]);
  });

  it("text gol sau fără secțiuni: listă goală", () => {
    expect(parseChangelog("")).toEqual([]);
    expect(parseChangelog("doar un titlu\n")).toEqual([]);
  });

  it("limitează numărul de intrări și lungimea fiecăruia", () => {
    const many = Array.from(
      { length: 80 },
      (_, i) => `## [1.0.${i}] - 2026-01-01\n${"x".repeat(5000)}\n`,
    ).join("\n");
    const entries = parseChangelog(many);
    expect(entries).toHaveLength(50);
    expect(entries.every((entry) => entry.body.length <= 3000)).toBe(true);
  });
});
