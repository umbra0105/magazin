import { loadEnv } from "@ecom/config";
import { issueContactToken } from "@ecom/core";

export const dynamic = "force-dynamic";

/**
 * Jetonul de timp pentru formularul de ofertă de pe paginile din cache. Același jeton pe care pagina de contact îl pune în
 * HTML: doar momentul emiterii, semnat; nu identifică pe nimeni și nu se păstrează nimic.
 */
export function GET(): Response {
  return Response.json(
    { token: issueContactToken(loadEnv().APP_KEY, new Date()) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
