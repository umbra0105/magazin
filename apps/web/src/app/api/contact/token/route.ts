import { loadEnv } from "@ecom/config";
import { issueContactToken } from "@ecom/core";

export const dynamic = "force-dynamic";

/**
 * Jetonul de timp al formularului de contact, pentru formularele puse în pagini din cache. Nu identifică pe nimeni; dovedește
 * doar cât a stat formularul deschis (aceleași limite ca pe pagina de contact).
 */
export function GET(): Response {
  return Response.json(
    { token: issueContactToken(loadEnv().APP_KEY, new Date()) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
