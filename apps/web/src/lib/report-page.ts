import type { PermissionSubject } from "@ecom/core";
import { formatMoney } from "@/lib/money-input";
import { parsePeriodParams, periodSearch, type SearchParams } from "@/lib/report-params";
import { getSettings } from "@/lib/services";

/**
 * Pregătirea unei pagini de raport: pagina cere ÎNTÂI accesul (`requireAdmin` cu permisiunea raportului), apoi aici se citesc setările
 * regionale și perioada din adresă. Paginile de raport sunt dinamice și nu folosesc cache partajat (date financiare).
 */
export async function loadReportPage(
  subject: PermissionSubject,
  searchParams: Promise<SearchParams>,
) {
  const params = await searchParams;
  const regional = await getSettings().getGroup("regional");
  const parsed = parsePeriodParams(params, regional.timezone, new Date());
  return {
    subject,
    params,
    regional,
    parsed,
    search: periodSearch(parsed),
    money: (minor: number) => formatMoney(minor, regional.currency, regional.locale),
  };
}
