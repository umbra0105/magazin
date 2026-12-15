/**
 * Adresa pe care aplicația își cheamă propriile rute interne din middleware (flagul de mentenanță și politica de securitate;
 * Edge nu are acces la baza de date). Fără ea, adresa vine din cerere, dar în spatele unui proxy cu TLS cererea poartă
 * `X-Forwarded-Proto: https`, iar Next compune atunci `https://<HOSTNAME>:<PORT>`, pe care serverul HTTP nu o servește: sondele
 * eșuează în tăcere (mentenanță ignorată, politică de conținut fără surse, fără HSTS). Faza 18b.
 *
 * `INTERNAL_APP_ORIGIN` vine DOAR din mediu, niciodată dintr-un antet sau din cerere, și se validează strict: `http://`, cu
 * port, pe bucla locală sau pe numele unui serviciu din rețeaua internă (o etichetă, fără puncte). Orice altceva se ignoră
 * și rămâne adresa cererii. Fără variabilă (dezvoltare), comportamentul nu se schimbă.
 */
const LOOPBACK = "127\\.0\\.0\\.1|localhost|\\[::1\\]";
const SERVICE_NAME = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const INTERNAL_ORIGIN = new RegExp(`^http://(?:${LOOPBACK}|${SERVICE_NAME}):(\\d{1,5})$`);

export function parseInternalOrigin(value: string | undefined): string | null {
  if (value === undefined) return null;
  const match = INTERNAL_ORIGIN.exec(value);
  const port = Number(match?.[1]);
  return match && port >= 1 && port <= 65_535 ? value : null;
}

/** Adresa pe care se cheamă aplicația singură: cea internă din mediu, dacă e validă, altfel cea a cererii. */
export function resolveSelfOrigin(
  requestOrigin: string,
  env: Readonly<Record<string, string | undefined>>,
): string {
  return parseInternalOrigin(env["INTERNAL_APP_ORIGIN"]) ?? requestOrigin;
}
