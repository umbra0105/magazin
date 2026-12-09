import { can, csvResponse } from "@ecom/core";
import { getMarketingAdmin, newsletterAdminEnabled } from "@/lib/marketing";
import { getCurrentSubject } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Lista abonaților în CSV pentru Excel, DOAR prin `csvResponse` (UTF-16LE cu BOM, TAB). Cere `marketing.manage`; descărcarea se
 * scrie în audit (scopul și numărul de rânduri, fără adrese). Cu funcția oprită nu există (404).
 */
export async function GET(request: Request): Promise<Response> {
  const subject = await getCurrentSubject();
  if (!subject || !can(subject, "marketing.manage")) {
    return new Response("Nu ai permisiunea să descarci lista", { status: 403 });
  }
  if (!(await newsletterAdminEnabled())) return new Response("Nu există", { status: 404 });
  const scope = new URL(request.url).searchParams.get("scop") === "toti" ? "all" : "confirmed";
  const { rows } = await getMarketingAdmin().exportSubscribers(subject, { scope });
  return csvResponse(rows, scope === "all" ? "abonati-toti.csv" : "abonati-confirmati.csv");
}
