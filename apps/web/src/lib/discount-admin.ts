import { DiscountAdminService, type DiscountStatistics } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getMessages } from "@/messages";
import { getAudit } from "./admin-writes";
import { bpsToPercentText } from "./customer-group-form";
import { formatMoney } from "./money-input";
import { getSettings } from "./services";

/** Serviciul de administrare a reducerilor; permisiunile se verifică în el (și, la acțiuni, în `withPermission`). */
export const getDiscountAdmin = (): DiscountAdminService =>
  new DiscountAdminService({
    db: getDb(),
    audit: getAudit(),
    getTimeZone: async () => (await getSettings().getGroup("regional")).timezone,
    getMaxBatchSize: async () => (await getSettings().getGroup("discounts")).maxBatchSize,
  });

export async function moneyText(): Promise<(minor: number) => string> {
  const { currency, locale } = await getSettings().getGroup("regional");
  return (minor) => formatMoney(minor, currency, locale);
}

/** Cardurile de cifre (docs/17 §4, 10b), cu textele gata formatate. */
export function statisticCards(
  stats: DiscountStatistics,
  money: (minor: number) => string,
): { key: string; label: string; value: string }[] {
  const labels = getMessages().admin.discounts.stats;
  return [
    { key: "activeUsages", label: labels.activeUsages, value: String(stats.activeUsages) },
    { key: "releasedUsages", label: labels.releasedUsages, value: String(stats.releasedUsages) },
    { key: "discountMinor", label: labels.discountMinor, value: money(stats.discountMinor) },
    { key: "salesMinor", label: labels.salesMinor, value: money(stats.salesMinor) },
  ];
}

/** Reducerea unui cupon, ca text pentru liste. */
export function discountValueText(
  row: { type: string; percentBps: number | null; amountMinor: number | null },
  money: (minor: number) => string,
): string {
  const text = getMessages().admin.discounts.value;
  if (row.type === "percent") return text.percent(bpsToPercentText(row.percentBps ?? 0));
  if (row.type === "fixed") return text.fixed(money(row.amountMinor ?? 0));
  return text.freeShipping;
}
