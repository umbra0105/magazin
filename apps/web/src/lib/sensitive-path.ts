/**
 * Adresele care trebuie ÎNCĂRCATE din nou, nu atinse prin navigare de client (Faza 18a): coșul, finalizarea și plata,
 * contul, autentificarea, adminul și API-ul. Un document păstrează politica de conținut cu care a fost încărcat, iar
 * paginile din cache nu restricționează scripturile; cele sensibile trebuie să-și primească politica strictă.
 */
const SENSITIVE_SECTIONS = [
  "/cos",
  "/checkout",
  "/comanda",
  "/oferta",
  "/plata-demo",
  "/cont",
  "/autentificare",
  "/inregistrare",
  "/recuperare-parola",
  "/resetare-parola",
  "/verificare-email",
  "/admin",
  "/api",
  "/descarca",
];

/** Forma unei destinații, ca la `next/link`. */
export type Href = string | { pathname?: string | null; query?: unknown; hash?: string | null };

export function isSensitiveHref(href: Href): boolean {
  const raw = typeof href === "string" ? href : (href.pathname ?? "");
  // doar parametri sau ancoră: aceeași pagină
  if (raw === "" || raw.startsWith("?") || raw.startsWith("#")) return false;
  let pathname: string;
  try {
    pathname = new URL(raw, "http://magazin.invalid").pathname;
  } catch {
    return false;
  }
  return SENSITIVE_SECTIONS.some(
    (section) => pathname === section || pathname.startsWith(`${section}/`),
  );
}

interface Router {
  push: (href: string) => void;
  replace: (href: string) => void;
}

/**
 * `router.push` / `router.replace`, dar cu încărcare completă spre adresele sensibile. Întoarce `true` când pagina se încarcă
 * din nou (atunci `router.refresh()` nu mai are rost).
 */
export function navigateTo(
  router: Router,
  href: string,
  options: { replace?: boolean } = {},
): boolean {
  if (isSensitiveHref(href)) {
    if (options.replace) window.location.replace(href);
    else window.location.assign(href);
    return true;
  }
  if (options.replace) router.replace(href);
  else router.push(href);
  return false;
}
