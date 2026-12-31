/**
 * «Setări» → «Actualizări»: datele se scriu în fusul magazinului, nu în al procesului care randează. Panoul e o componentă de
 * client randată și pe server: fără fus, serverul (UTC) și browserul scriu ore diferite, iar React dă eroarea de hidratare #418.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { UpdatesPanel, type UpdatesView } from "@/components/admin/system/updates-panel";

vi.mock("@/app/(admin)/admin/sistem/actions", () => ({ checkIntegrityAction: vi.fn() }));

// un fus departe de al oricărei mașini de test (UTC+14), ca o dată scrisă fără fus să iasă altfel
const ZONE = "Pacific/Kiritimati";
const at = new Date(Date.now() - 3 * 86_400_000).toISOString();
const inStore = new Date(at).toLocaleString("ro-RO", { timeZone: ZONE });

const view: UpdatesView = {
  codeVersion: "1.0.0",
  databaseVersion: "1.0.0",
  databaseNewer: false,
  available: { version: "1.0.1", checkedAt: at, notes: "" },
  history: [{ at, from: "0.9.0", to: "1.0.0", result: "success", note: "" }],
  integrity: { status: "ok", checkedAt: at, total: 3 } as UpdatesView["integrity"],
  changelog: [],
};

describe("datele din panoul de actualizări", () => {
  it("versiunea disponibilă, istoricul și verificarea integrității: în fusul magazinului", () => {
    const complete = {
      ...view,
      integrity: { ...view.integrity, modified: [], missing: [], added: [], truncated: false },
    } as UpdatesView;
    const out = renderToStaticMarkup(h(UpdatesPanel, { view: complete, timeZone: ZONE }));
    expect(out.split(inStore)).toHaveLength(4);
  });
});
