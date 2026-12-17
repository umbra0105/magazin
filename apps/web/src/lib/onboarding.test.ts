import { describe, expect, it } from "vitest";
import { ONBOARDING_STEPS, ONBOARDING_STEP_IDS } from "@ecom/core";
import { getMessages } from "@/messages";
import { ADMIN_NAV, type AdminNavItem } from "./admin-nav";
import { ONBOARDING_HREFS } from "./onboarding";

const items: AdminNavItem[] = ADMIN_NAV.flatMap((entry) => [...(entry.children ?? [])]);
const m = getMessages().admin.onboarding;

describe("legăturile pașilor «Primii pași»", () => {
  it("fiecare pas are o adresă (sau explicit niciuna) și o definiție", () => {
    expect(Object.keys(ONBOARDING_HREFS).sort()).toEqual([...ONBOARDING_STEP_IDS].sort());
    expect(ONBOARDING_STEPS.map((step) => step.id)).toEqual([...ONBOARDING_STEP_IDS]);
  });

  it.each(ONBOARDING_STEPS.map((step) => [step.id]))(
    "«%s» trimite la un element existent din meniu, cu aceeași permisiune",
    (id) => {
      const href = ONBOARDING_HREFS[id];
      const step = ONBOARDING_STEPS.find((candidate) => candidate.id === id);
      if (href === null) {
        // fără ecran: doar memento-ul pentru Owner
        expect(step?.access).toBe("owner");
        return;
      }
      const item = items.find((candidate) => candidate.href === href);
      expect(item, `${id}: ${href} nu e în meniu`).toBeDefined();
      // un pas nu poate fi vizibil cuiva care nu are voie pe ecranul spre care trimite
      expect(item?.permission, id).toBe(step?.access);
    },
  );

  it("fiecare pas are titlu și explicație în română, scrise în traduceri", () => {
    for (const id of ONBOARDING_STEP_IDS) {
      const text = m.steps[id];
      expect(text.title.trim().length, id).toBeGreaterThan(3);
      expect(text.why.trim().endsWith("."), id).toBe(true);
    }
  });
});
