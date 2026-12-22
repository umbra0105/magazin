/**
 * Linkurile din emailuri, construite din `APP_URL` (niciodată din header-ul Host al unei cereri).
 * Tokenul stă în FRAGMENT (`#token=…`): fragmentul nu e trimis niciodată serverului, deci nu apare
 * în logurile aplicației, ale proxy-ului sau ale CDN-ului și nu pleacă în antetul `Referer`.
 * Pagina îl citește în browser și îl trimite în corpul unui POST.
 */

function origin(appUrl: string): string {
  const url = new URL(appUrl);
  return url.origin;
}

export function buildVerifyEmailLink(appUrl: string, token: string): string {
  return `${origin(appUrl)}/verificare-email#token=${encodeURIComponent(token)}`;
}

export function buildResetPasswordLink(appUrl: string, token: string): string {
  return `${origin(appUrl)}/resetare-parola#token=${encodeURIComponent(token)}`;
}

/** Pagina de cerere a resetării parolei (fără token): din emailul de alertă, «dacă nu ai fost tu». */
export function buildPasswordRecoveryLink(appUrl: string): string {
  return `${origin(appUrl)}/recuperare-parola`;
}

/** Linkul ofertei de plată: `/oferta/{jeton}` (pagina e noindex și fără referrer; jetonul de 256 de biți e singura autorizare). */
export function buildOfferLink(appUrl: string, token: string): string {
  return `${origin(appUrl)}/oferta/${encodeURIComponent(token)}`;
}

/**
 * Linkul invitației de administrare: `/admin/invitatie/{jeton}` (forma cerută pentru această pagină; e noindex, fără
 * referrer și fără cache, iar jetonul de 256 de biți merge o singură dată și expiră).
 */
export function buildAdminInviteLink(appUrl: string, token: string): string {
  return `${origin(appUrl)}/admin/invitatie/${encodeURIComponent(token)}`;
}

/** Pagina produsului (`/produs/{slug}`), pentru emailul «Anunță-mă când revine»: fără token, fără query, slugul codificat. */
export function buildProductLink(appUrl: string, slug: string): string {
  return `${origin(appUrl)}/produs/${encodeURIComponent(slug)}`;
}
