/**
 * Răspunsul rutei `/feed/google.xml` (Faza 17d), separat de rută ca regula să se poată testa: cu flag-ul `merchantFeed` oprit adresa
 * răspunde 404, ca și cum n-ar exista, iar feed-ul nici nu se construiește. Altfel XML, fără cookie-uri, fără cache în fața aplicației
 * (serviciul își ține singur rezultatul `feed.cacheMinutes` minute; un cache din fața lui ar ascunde oprirea flag-ului).
 */
export async function feedResponse(deps: {
  enabled: () => Promise<boolean>;
  getXml: () => Promise<string>;
}): Promise<Response> {
  if (!(await deps.enabled())) return new Response(null, { status: 404 });
  return new Response(await deps.getXml(), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
