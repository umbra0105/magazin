import { describe, expect, it } from "vitest";
import { NIR_TEMPLATE_HEADER, nirReportRows, nirTemplateRows } from "./nir-report";
import type { NirReport } from "./nir-plan";

const EMPTY: NirReport = {
  counters: {
    fileRows: 0,
    updated: 0,
    unchanged: 0,
    unknownCodes: 0,
    invalid: 0,
    ignored: 0,
    unitDifferent: 0,
    multiSameDay: 0,
  },
  updated: [],
  unchanged: [],
  unknown: [],
  invalid: [],
  unitDifferent: [],
  multiSameDay: [],
  otherDocTypes: [],
} as unknown as NirReport;

const NOW = new Date("2026-05-10T12:00:00Z");

describe("șablonul și raportul NIR după statutul de TVA", () => {
  it("plătitor (implicit): «Preț fără TVA», șablonul neschimbat", () => {
    expect(nirReportRows(EMPTY)[0]).toContain("Preț fără TVA (lei)");
    expect(nirTemplateRows(NOW)).toEqual(nirTemplateRows(NOW, { vatPayer: true }));
    expect(JSON.stringify(nirTemplateRows(NOW))).not.toContain("furnizorului");
  });

  it("neplătitor: suma plătită, explicată; antetul citit de import rămâne același", () => {
    expect(nirReportRows(EMPTY, { vatPayer: false })[0]).toContain("Preț plătit (lei)");
    const rows = nirTemplateRows(NOW, { vatPayer: false });
    expect(rows[0]).toEqual([...NIR_TEMPLATE_HEADER]);
    expect(JSON.stringify(rows)).toContain("suma plătită, cu TVA-ul furnizorului");
  });
});
