import { can, csvResponse } from "@ecom/core";
import { getFeatureFlags } from "@/lib/services";
import { getCurrentSubject } from "@/lib/session";
import { getVoucherAdminService } from "@/lib/voucher-admin-wiring";
import { voucherDebtRange } from "@/lib/voucher-debt-range";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Raportul «datorie în vouchere» în CSV pentru Excel (Faza 15c), DOAR prin `csvResponse` (UTF-16LE cu BOM, TAB). Cere
 * `vouchers.report.export` și flag-ul `vouchers`. Nu conține coduri sau date personale; descărcarea se scrie în audit.
 */
export async function GET(request: Request): Promise<Response> {
  if (!(await getFeatureFlags().isEnabled("vouchers"))) {
    return new Response("Pagina nu există", { status: 404 });
  }
  const subject = await getCurrentSubject();
  if (!subject || !can(subject, "vouchers.report.export")) {
    return new Response("Nu ai permisiunea să descarci raportul", { status: 403 });
  }
  const url = new URL(request.url);
  const range = voucherDebtRange(
    url.searchParams.get("de-la") ?? undefined,
    url.searchParams.get("pana-la") ?? undefined,
    new Date(),
  );
  if (!range.ok) return new Response("Perioada nu e validă (AAAA-LL-ZZ)", { status: 400 });
  const rows = await getVoucherAdminService().debtExport(subject, range);
  return csvResponse(rows, "vouchere-datorie.csv");
}
