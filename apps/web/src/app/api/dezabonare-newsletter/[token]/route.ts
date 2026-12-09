import { getLogger } from "@ecom/shared";
import { getNewsletterService } from "@/lib/newsletter";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Dezabonarea cu un click din clientul de email (RFC 8058, antetul `List-Unsubscribe-Post`; Faza 17c). Jetonul semnat din adresă
 * e singura autorizare: fără semnătură validă nu se poate forma. Funcționează ÎNTOTDEAUNA, indiferent de flag-uri sau setări.
 * Răspunsul e același pentru un jeton valid pentru un abonat șters și pentru unul valid existent; un jeton alterat dă 404.
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await context.params;
  try {
    const outcome = await getNewsletterService().unsubscribe(token.slice(0, 200));
    if (outcome === "invalid")
      return Response.json({ code: "NOT_FOUND" }, { status: 404, headers: NO_STORE });
    return Response.json({ status: "unsubscribed" }, { headers: NO_STORE });
  } catch (error) {
    const { name, code } = error as { name?: unknown; code?: unknown };
    getLogger().error({ name, code }, "dezabonarea de la newsletter (un click) a eșuat");
    return Response.json({ code: "INTERNAL" }, { status: 500, headers: NO_STORE });
  }
}

/** O deschidere cu GET nu schimbă nimic (scanerele de linkuri nu dezabonează pe nimeni). */
export function GET(): Response {
  return new Response(null, { status: 405, headers: { ...NO_STORE, Allow: "POST" } });
}
