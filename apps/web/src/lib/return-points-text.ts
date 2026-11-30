import type { ReturnPointsPreview } from "@ecom/core";
import { getMessages } from "@/messages";
import { pointsText } from "./checkout-dto";
import { formatMoney } from "./money-input";

/** Rândurile de pe ecranul de rambursare a unui retur: câte puncte se întorc și, dacă e cazul, reducerea aferentă. */
export interface ReturnPointsDto {
  pointsLine: string;
  discountLine: string | null;
}

export function returnPointsDto(
  preview: ReturnPointsPreview | null,
  format: { currency: string; locale: string },
): ReturnPointsDto | null {
  if (!preview) return null;
  const m = getMessages().admin.returns.actions;
  return {
    pointsLine: m.pointsBack(preview.points, pointsText(preview.points)),
    discountLine:
      preview.discountMinor > 0
        ? m.pointsDiscount(formatMoney(preview.discountMinor, format.currency, format.locale))
        : null,
  };
}
