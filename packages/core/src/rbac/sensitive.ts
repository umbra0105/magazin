import type { PermissionKey } from "./catalog";

/**
 * Permisiunile care scriu bani, plăți sau prețuri. La acțiunile cu una din ele, drepturile actorului se recitesc din bază,
 * în tranzacție, iar o retragere a accesului așteaptă sfârșitul acțiunii (`createRightsHold`).
 * `users.manage` lipsește intenționat: scrierile pe conturi și roluri iau ele blocarea (`asUserManager`), iar aici s-ar
 * bloca pe ele însele.
 */
export const SENSITIVE_WRITE_PERMISSIONS: ReadonlySet<PermissionKey> = new Set([
  // plăți și bani
  "payments.refund",
  "payments.configure",
  "orders.refund",
  "orders.mark_paid",
  "orders.cancel",
  "orders.offers",
  "returns.manage",
  "invoices.write",
  "invoices.configure",
  "vouchers.adjust",
  "vouchers.cancel",
  "vouchers.configure",
  "vouchers.reveal_code",
  "loyalty.adjust",
  "loyalty.configure",
  // prețuri
  "products.write",
  "products.cost.edit",
  "products.cost.import",
  "discounts.write",
  "customers.write",
  "customers.groups.manage",
  // TVA, transport, limite și chei
  "settings.write",
  "integrations.write",
]);
