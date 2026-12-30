import type { Page } from "@playwright/test";

/**
 * Formularele înainte de activarea paginii: comune testelor care țin JavaScript-ul pe loc (vitrină, asistentul de instalare,
 * administrare).
 */
export const SCRIPTS = /\/_next\/static\/.*\.js/;

/** Ține pe loc JavaScript-ul paginilor cerute de acum; întoarce funcția care îl lasă să treacă. */
export async function holdScripts(page: Page): Promise<() => Promise<void>> {
  let open!: () => void;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  await page.route(SCRIPTS, async (route) => {
    await gate;
    await route.continue();
  });
  return async () => {
    open();
    await page.waitForLoadState("networkidle");
    await page.unroute(SCRIPTS);
    // fără blocare nu există un semn de activare: se lasă hidratarea și efectele de la montare să treacă
    await page.waitForTimeout(700);
  };
}

export interface FormControls {
  /** Câte formulare trimise din JavaScript sunt în pagină. */
  forms: number;
  /** Câmpurile și butoanele lor care primesc interacțiune. */
  enabled: string[];
  /** Cele inactive care arată ca unele active. */
  lookingActive: string[];
}

/**
 * Câmpurile și butoanele formularelor trimise din JavaScript. Un formular cu `action` sau cu `method="get"` (filtre, acțiune de
 * server, export) merge și fără JavaScript: trimiterea lui nativă e cea corectă, deci nu are ce aștepta.
 */
export function formControls(page: Page): Promise<FormControls> {
  return page.evaluate(() => {
    const forms = Array.from(document.querySelectorAll('form:not([action]):not([method="get" i])'));
    const controls = forms.flatMap((form) =>
      Array.from(
        form.querySelectorAll<HTMLElement>("input:not([type=hidden]), select, textarea, button"),
      ),
    );
    const name = (el: Element) => {
      const form = el.closest("form");
      const mark = Array.from(form?.attributes ?? [])
        .map((attribute) => attribute.name)
        .filter((attribute) => attribute.startsWith("data-"))
        .join(",");
      return `${el.tagName.toLowerCase()}[${el.getAttribute("id") ?? el.getAttribute("name") ?? el.getAttribute("type") ?? ""}] ${(el.textContent ?? "").trim().slice(0, 30)} {${mark}}`;
    };
    const opacity = (el: Element | null): number =>
      el ? Number(getComputedStyle(el).opacity) * opacity(el.parentElement) : 1;
    return {
      forms: forms.length,
      enabled: controls.filter((el) => !el.matches(":disabled")).map(name),
      lookingActive: controls
        .filter((el) => el.matches(":disabled") && el.checkVisibility() && opacity(el) > 0.9)
        .map(name),
    };
  });
}
