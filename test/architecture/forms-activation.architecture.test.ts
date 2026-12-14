import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Formularele paginilor încărcate din nou (Faza 18a). Între afișarea HTML-ului și activarea paginii, un câmp primește text care
 * apoi se șterge, un buton nu face nimic, iar un formular fără `method` se trimite nativ, cu datele în adresă. De aceea orice
 * formular al vitrinei și al autentificării, și butoanele paginilor de comandă și de cont, stau în `UntilActive`, care le ține
 * inactive până atunci. Comportamentul e verificat în browser de `e2e/forms-activation.spec.ts`; aici doar nu scapă unul nou.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const WEB = "apps/web/src";
const FORM_DIRS = [`${WEB}/components/auth`, `${WEB}/components/storefront`];

/** Componente doar cu butoane (fără `<form onSubmit>`) și paginile cu butoane randate de server. */
const BUTTON_FILES = [
  "components/storefront/reviews/account-reviews.tsx",
  "components/storefront/account/account-sign-out.tsx",
  "components/storefront/account/cancel-return-button.tsx",
  "components/storefront/account/reorder-button.tsx",
  "components/storefront/checkout/verify-email-notice.tsx",
  "components/storefront/offer/offer-continue.tsx",
  "components/storefront/payment/card-payment-status.tsx",
  "components/storefront/payment/pay-by-link-button.tsx",
  "app/(storefront)/cos/page.tsx",
  "app/(storefront)/cont/favorite/page.tsx",
].map((path) => `${WEB}/${path}`);

/** Formulare de pe pagini care NU se încarcă din nou. */
const EXEMPT: Record<string, string> = {
  [`${WEB}/components/storefront/contact/contact-form.tsx`]:
    "pagina de contact se atinge tot prin navigare de client",
  [`${WEB}/components/storefront/catalog/purchase-panel.tsx`]:
    "pagina de produs e servită din cache și se atinge tot prin navigare de client",
};

export interface SourceFile {
  path: string;
  content: string;
}

const stripComments = (content: string): string =>
  content.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const gated = (code: string): boolean => /<UntilActive[\s>]/.test(code);

export function findUngatedForms(files: readonly SourceFile[]): string[] {
  return files
    .filter(({ path }) => FORM_DIRS.some((dir) => path.startsWith(`${dir}/`)) && !(path in EXEMPT))
    .filter(({ content }) => {
      const code = stripComments(content);
      return /<form[\s>]/.test(code) && /onSubmit=\{/.test(code) && !gated(code);
    })
    .map(({ path }) => `${path}: formular fără UntilActive`);
}

function sources(dir: string): SourceFile[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    if (!/\.tsx$/.test(name) || /\.(test|e2e)\.tsx$/.test(name)) return [];
    return [
      { path: relative(root, full).replaceAll("\\", "/"), content: readFileSync(full, "utf8") },
    ];
  });
}

describe("formularele sunt inactive până la activarea paginii", () => {
  const files = sources(join(root, WEB));

  it("niciun formular al vitrinei sau al autentificării fără UntilActive", () => {
    expect(files.length).toBeGreaterThan(200);
    expect(findUngatedForms(files)).toEqual([]);
  });

  it("componentele și paginile cu butoane folosesc UntilActive", () => {
    const missing = BUTTON_FILES.filter((path) => {
      const file = files.find((entry) => entry.path === path);
      return !file || !gated(stripComments(file.content));
    });
    expect(missing).toEqual([]);
  });

  it("prinde un formular nou fără UntilActive și nu se plânge de cel protejat", () => {
    const path = `${WEB}/components/storefront/nou.tsx`;
    const form = "<form noValidate onSubmit={save}><input /></form>";
    expect(findUngatedForms([{ path, content: form }])).toHaveLength(1);
    expect(
      findUngatedForms([
        { path, content: form.replace("<input />", "<UntilActive><input /></UntilActive>") },
      ]),
    ).toEqual([]);
  });
});
