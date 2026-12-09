import { KpiCard } from "@ecom/ui";
import { getMessages } from "@/messages";

/** Cifrele cupoanelor sau ale unui cupon (docs/17 §4, 10b), calculate din utilizări. */
export function DiscountStats({
  cards,
}: {
  cards: { key: string; label: string; value: string }[];
}) {
  return (
    <section
      aria-label={getMessages().admin.discounts.stats.label}
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      data-discount-stats
    >
      {cards.map((card) => (
        <KpiCard key={card.key} label={card.label} value={card.value} data-stat={card.key} />
      ))}
    </section>
  );
}
