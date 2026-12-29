import { buildAccountExport } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { allowAccountRequest, getCustomer } from "@/lib/account";
import { getMessages } from "@/messages";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Exportul GDPR al contului (Faza 14): un fișier JSON cu datele clientului autentificat (cont, adrese, preferințe, favorite, comenzi
 * cu linii și sume, retururi). Doar datele lui: fără câmpuri interne, fără costuri, fără note ale adminului. Limitat ca frecvență pe
 * client; nu se pune în cache. Doar citire (GET), apelat din buton cu fetch; cookie-ul de sesiune e SameSite=Lax, deci o navigare dintr-un alt site nu poate citi răspunsul.
 */
export async function GET(): Promise<Response> {
  const customer = await getCustomer();
  const texts = getMessages().downloads;
  if (!customer) return new Response(texts.loginRequired, { status: 401 });
  if (!(await allowAccountRequest("export", customer.user.id))) {
    return new Response(texts.tooMany, { status: 429, headers: { "retry-after": "3600" } });
  }
  try {
    const now = new Date();
    const dump = await buildAccountExport(getDb(), customer.user, now);
    const day = now.toISOString().slice(0, 10);
    return new Response(JSON.stringify(dump, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="date-cont-${day}.json"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    getLogger().error({ err: error }, "exportul contului a eșuat");
    return new Response(texts.exportFailed, { status: 500 });
  }
}
