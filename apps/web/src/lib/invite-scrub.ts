/**
 * Jetonul invitației de administrare stă în adresă (`/admin/invitatie/<jeton>`). Aplicația nu loghează adrese; singurul
 * loc din care ar putea pleca e un raport de eroare (adresa cererii, referer, firimituri), deci aici se maschează.
 */
const INVITE_PATH = /(\/admin\/invitatie\/)[A-Za-z0-9_%-]+/g;

export function scrubInviteToken<T extends object>(event: T): T {
  const text = JSON.stringify(event);
  if (!text.includes("/admin/invitatie/")) return event;
  return JSON.parse(text.replace(INVITE_PATH, "$1[jeton]")) as T;
}
