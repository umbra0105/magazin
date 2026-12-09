import { can, csvResponse, DiscountAdminError } from "@ecom/core";
import { getDiscountAdmin } from "@/lib/discount-admin";
import { getCurrentSubject } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Lista de coduri a unui lot, în CSV pentru Excel, DOAR prin `csvResponse` (UTF-16LE cu BOM, TAB). Cere `discounts.write`;
 * descărcarea se scrie în audit (fără coduri). Adresa conține doar identificatorul lotului, nu coduri.
 */
export async function GET(request: Request): Promise<Response> {
  const subject = await getCurrentSubject();
  if (!subject || !can(subject, "discounts.write")) {
    return new Response("Nu ai permisiunea să descarci codurile", { status: 403 });
  }
  const batchId = new URL(request.url).searchParams.get("lot") ?? "";
  if (!/^[A-Za-z0-9-]{1,64}$/.test(batchId)) {
    return new Response("Lotul nu există", { status: 404 });
  }
  try {
    const { rows } = await getDiscountAdmin().exportBatch(subject, batchId);
    return csvResponse(rows, "coduri-de-reducere.csv");
  } catch (error) {
    if (error instanceof DiscountAdminError) {
      return new Response("Lotul nu există", { status: 404 });
    }
    throw error;
  }
}
