import Link from "next/link";
import type { DeliveryTariffGap } from "@ecom/core";
import { Badge } from "@ecom/ui";
import { getMessages } from "@/messages";

const m = getMessages().admin.dashboard.delivery;

/**
 * Tarifele de livrare care lipsesc (mini-faza `reparatii-proba`): fără curier activ, comenzile cu livrare din județele fără
 * tarif nu se pot plasa. Starea e scrisă în cuvinte, cu legătura spre «Zone de livrare».
 */
export function ShippingCard({
  gap,
  pickupAvailable,
}: {
  gap: DeliveryTariffGap;
  pickupAvailable: boolean;
}) {
  return (
    <section
      aria-labelledby="delivery-heading"
      data-delivery-gap={gap.kind}
      className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="delivery-heading" className="text-section">
          {m.heading}
        </h2>
        <Badge variant={gap.kind === "all" ? "danger" : "warning"} dot>
          {gap.kind === "all" ? m.all : m.partial(gap.uncovered)}
        </Badge>
      </div>
      <div role="alert" className="flex flex-col gap-1 text-body">
        <p>{gap.kind === "all" ? m.allExplanation : m.partialExplanation}</p>
        {pickupAvailable ? <p>{m.pickupStillWorks}</p> : null}
        <p>
          <Link
            href="/admin/setari/livrare"
            className="inline-flex min-h-11 items-center underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {m.action}
          </Link>
        </p>
      </div>
    </section>
  );
}
