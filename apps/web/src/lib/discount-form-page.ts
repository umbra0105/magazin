import { can, type PermissionSubject } from "@ecom/core";
import { getDiscountAdmin } from "./discount-admin";
import { getSettings } from "./services";

/** Ce au în comun paginile cu formularul de cupon: listele din care se alege, fusul orar, maximul lotului și drepturile. */
export async function discountFormContext(subject: PermissionSubject) {
  const settings = getSettings();
  const [options, regional, discounts] = await Promise.all([
    getDiscountAdmin().formOptions(subject),
    settings.getGroup("regional"),
    settings.getGroup("discounts"),
  ]);
  return {
    options,
    timeZone: regional.timezone,
    maxBatch: discounts.maxBatchSize,
    canWrite: can(subject, "discounts.write"),
  };
}
