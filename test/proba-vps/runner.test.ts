import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, test } from "vitest";

import {
  runProbes,
  SkipProbe,
  StopRun,
  type Probe,
  type ProbeHost,
} from "../../scripts/proba-vps/runner";

interface Log {
  ran: string[];
}

function host(log: Log): ProbeHost<Log> {
  return {
    async open() {
      const problems: string[] = [];
      return {
        context: log,
        finish: async () => ({ problems, screenshot: null }),
      };
    },
  };
}

const probe = (
  id: string,
  run: (log: Log) => Promise<void> = async () => {},
  needs?: string[],
): Probe<Log> => ({
  id,
  title: id,
  ...(needs ? { needs } : {}),
  run: async (log) => {
    log.ran.push(id);
    await run(log);
  },
});

const base = { redact: (text: string) => text, say: () => {} };

describe("orchestrarea probei", () => {
  test("dacă poarta de siguranță oprește, nicio probă nu pornește", async () => {
    const log: Log = { ran: [] };
    const result = await runProbes({
      ...base,
      host: host(log),
      probes: [probe("a"), probe("b")],
      gate: async () => ["sunt chei reale de plată"],
    });
    expect(log.ran).toEqual([]);
    expect(result.stopped).toEqual(["sunt chei reale de plată"]);
    expect(result.outcomes.map((o) => o.status)).toEqual(["sarit", "sarit"]);
  });

  test("o poartă care aruncă oprește tot (la îndoială nu pornim)", async () => {
    const log: Log = { ran: [] };
    const result = await runProbes({
      ...base,
      host: host(log),
      probes: [probe("a")],
      gate: async () => {
        throw new Error("jurnalul nu se poate citi");
      },
    });
    expect(log.ran).toEqual([]);
    expect(result.stopped[0]).toContain("jurnalul nu se poate citi");
  });

  test("o probă picată nu oprește restul, dar cele care depind de ea sunt sărite cu motiv", async () => {
    const log: Log = { ran: [] };
    const result = await runProbes({
      ...base,
      host: host(log),
      gate: async () => [],
      probes: [
        probe("produs", async () => {
          throw new Error("nu s-a publicat");
        }),
        probe("comanda", undefined, ["produs"]),
        probe("contact"),
      ],
    });
    expect(log.ran).toEqual(["produs", "contact"]);
    expect(result.outcomes.map((o) => o.status)).toEqual(["picat", "sarit", "trecut"]);
    expect(result.outcomes[1]?.detail.join(" ")).toContain("produs");
    expect(result.stopped).toEqual([]);
  });

  test("o probă se poate sări singură, cu motiv", async () => {
    const result = await runProbes({
      ...base,
      host: host({ ran: [] }),
      gate: async () => [],
      probes: [
        probe("www", async () => {
          throw new SkipProbe("nu există adresa www");
        }),
      ],
    });
    expect(result.outcomes[0]).toMatchObject({ status: "sarit", detail: ["nu există adresa www"] });
  });

  test("StopRun oprește toate probele următoare", async () => {
    const log: Log = { ran: [] };
    const result = await runProbes({
      ...base,
      host: host(log),
      gate: async () => [],
      probes: [
        probe("metode", async () => {
          throw new StopRun("metodă de plată reală la finalizare");
        }),
        probe("contact"),
      ],
    });
    expect(log.ran).toEqual(["metode"]);
    expect(result.stopped).toEqual(["metodă de plată reală la finalizare"]);
    expect(result.outcomes[1]?.status).toBe("sarit");
  });

  test("problemele adunate în timpul probei o pică, iar secretele sunt ascunse", async () => {
    const result = await runProbes({
      say: () => {},
      redact: (text: string) => text.replaceAll("parola-mea", "«ascuns»"),
      host: {
        async open() {
          return {
            context: null,
            finish: async () => ({
              problems: ["eroare în consolă: parola-mea"],
              screenshot: null,
            }),
          };
        },
      },
      gate: async () => [],
      probes: [{ id: "x", title: "x", run: async () => {} }],
    });
    expect(result.outcomes[0]).toMatchObject({
      status: "picat",
      detail: ["eroare în consolă: «ascuns»"],
    });
  });
});

const ROOT = "scripts/proba-vps";
function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return sources(full);
    return entry.name.endsWith(".ts") ? [full.replaceAll("\\", "/")] : [];
  });
}

describe("arhitectura rulatorului", () => {
  const files = sources(ROOT);

  test("nu importă baza de date, codul aplicației sau testele existente", () => {
    for (const file of files) {
      const imports = [...readFileSync(file, "utf8").matchAll(/from\s+"([^"]+)"/g)].map(
        (match) => match[1] ?? "",
      );
      for (const spec of imports) {
        const allowed =
          spec.startsWith("node:") ||
          spec === "@playwright/test" ||
          // doar registrul meniului (date pure, cu importuri de tipuri)
          spec.endsWith("apps/web/src/lib/admin-nav") ||
          (spec.startsWith(".") && !/(apps|packages|e2e)\//.test(spec));
        expect(allowed, `${file} importă «${spec}»`).toBe(true);
      }
    }
  });

  test("nu pornește comenzi de sistem, restaurări sau interogări SQL", () => {
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(
        /child_process|DATABASE_URL|\bDROP TABLE\b|TRUNCATE|restore\.sh/,
      );
    }
  });

  test("probele apasă doar prin «click» cu gardă, nu direct", () => {
    const probes = files.filter((file) => file.includes("/probes/"));
    expect(probes.length).toBeGreaterThan(0);
    for (const file of probes) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/\.(click|dblclick|tap)\(/);
    }
  });
});
