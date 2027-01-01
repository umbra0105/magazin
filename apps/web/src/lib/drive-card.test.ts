/**
 * Cardul «Copia în Google Drive» din Panou (mini-faza `copii-si-email`), randat static: apare doar când e o problemă, se
 * anunță (role="alert"), spune ce e de făcut și că fotografiile nu se șterg ca să se facă loc.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DriveStatus } from "@ecom/core";
import { DriveCard } from "@/components/admin/dashboard/drive-card";
import { formatDateTime } from "@/lib/format-date";

const LAST = new Date(Date.now() - 50 * 3_600_000);
const html = (status: DriveStatus): string =>
  renderToStaticMarkup(h(DriveCard, { status, locale: "ro-RO", timeZone: "Europe/Bucharest" }));

describe("cardul copiei din Google Drive", () => {
  it.each(["not_configured", "pending", "ok"] as const)("«%s»: fără card", (health) => {
    expect(html({ health, lastSuccessAt: null })).toBe("");
  });

  it.each([
    ["failed", "a eșuat"],
    ["overdue", "de peste 36 de ore"],
    ["space_low", "Fotografiile nu se șterg ca să se facă loc"],
  ] as const)("problema «%s» se anunță, cu ce e de făcut", (health, text) => {
    const out = html({ health, lastSuccessAt: LAST });
    expect(out).toContain('role="alert"');
    expect(out).toContain('id="copie-drive"');
    expect(out).toContain(text);
    expect(out).toContain(formatDateTime(LAST, "ro-RO", "Europe/Bucharest"));
    expect(out).toContain("instrucțiuni");
  });

  it("fără nicio copie ajunsă: spune asta", () => {
    expect(html({ health: "failed", lastSuccessAt: null })).toContain(
      "Încă nu a ajuns nicio copie în Google Drive.",
    );
  });
});
