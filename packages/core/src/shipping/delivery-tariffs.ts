import type { Db } from "../db-tx";
import type { CountyOption } from "../geo/siruta-store";
import { createPrismaShippingStore } from "./shipping-service";

/**
 * Ce lipsește din tarifele de livrare (avertismentul din «Panou»): fără curier activ, un județ fără zonă cu tarif activ nu are
 * nicio ofertă de livrare, deci comenzile de acolo cu livrare nu se pot plasa.
 */
export interface DeliveryTariffGap {
  /** `all`: niciun județ nu are tarif; `partial`: doar unele. */
  kind: "all" | "partial";
  uncovered: number;
  total: number;
}

export async function readDeliveryTariffGap(
  db: Db,
  input: { carrierActive: boolean; counties: () => Promise<CountyOption[]> },
): Promise<DeliveryTariffGap | null> {
  if (input.carrierActive) return null;
  const [zones, counties] = await Promise.all([
    createPrismaShippingStore(db).zones(),
    input.counties(),
  ]);
  const covered = new Set(
    zones
      .filter((zone) => zone.methods.some((method) => method.type !== "pickup"))
      .flatMap((zone) => zone.countyCodes),
  );
  if (covered.size === 0)
    return { kind: "all", uncovered: counties.length, total: counties.length };
  const uncovered = counties.filter((county) => !covered.has(county.code)).length;
  return uncovered === 0 ? null : { kind: "partial", uncovered, total: counties.length };
}
