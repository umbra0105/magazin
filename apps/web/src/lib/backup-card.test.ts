/**
 * Cardul «Copia de siguranță zilnică» din Panou (mini-faza `alerta-copie`), randat static: fără programare nu se arată, o problemă
 * se anunță (role="alert") cu ce e de făcut, iar data ultimei copii reușite e mereu scrisă în fusul magazinului.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BackupStatus } from "@ecom/core";
import { BackupCard } from "@/components/admin/dashboard/backup-card";
import { formatDateTime } from "@/lib/format-date";

const LAST = new Date(Date.now() - 30 * 3_600_000);
const html = (status: BackupStatus): string =>
  renderToStaticMarkup(h(BackupCard, { status, locale: "ro-RO", timeZone: "Europe/Bucharest" }));

describe("cardul copiei de siguranță", () => {
  it("fără nicio programare anunțată nu se arată nimic", () => {
    expect(html({ health: "not_configured", lastSuccessAt: null, time: "" })).toBe("");
  });

  it("copia la zi: data ultimei reușite, fără avertisment", () => {
    const out = html({ health: "ok", lastSuccessAt: LAST, time: "03:17" });
    expect(out).toContain('data-backup="ok"');
    expect(out).toContain(formatDateTime(LAST, "ro-RO", "Europe/Bucharest"));
    expect(out).not.toContain('role="alert"');
  });

  it.each([
    ["failed", "a eșuat"],
    ["overdue", "de peste 26 de ore"],
  ] as const)("problema «%s» se anunță, cu ce e de făcut", (health, text) => {
    const out = html({ health, lastSuccessAt: null, time: "03:17" });
    expect(out).toContain('role="alert"');
    expect(out).toContain('id="copie-de-siguranta"');
    expect(out).toContain(text);
    expect(out).toContain("Încă nu există o copie programată reușită.");
    expect(out).toContain("instrucțiuni");
  });

  it("programarea scoasă: scrie că e oprită, fără avertisment", () => {
    const out = html({ health: "off", lastSuccessAt: LAST, time: "" });
    expect(out).toContain("Oprită");
    expect(out).not.toContain('role="alert"');
  });
});
