import { KpiContent, buttonVariants, cn, kpiCardVariants } from "@ecom/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatVariationTenths } from "@ecom/core";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports;

/**
 * Variația față de perioada anterioară (docs/17 §3): săgeată ȘI semn (+/−), fără să se bazeze pe culoare; `null` → «—» (perioada
 * anterioară n-are date, deci nu se compară). Pentru cititoarele de ecran se spune în cuvinte.
 */
export function VariationLine({ tenths }: { tenths: number | null }) {
  if (tenths === null) {
    return (
      <span title={m.variation.noneHelp}>
        {m.variation.none} <span className="sr-only">{m.variation.noneHelp}</span>
      </span>
    );
  }
  const arrow = tenths > 0 ? "▲" : tenths < 0 ? "▼" : "■";
  const word = tenths > 0 ? m.variation.up : tenths < 0 ? m.variation.down : m.variation.flat;
  return (
    <span>
      <span aria-hidden="true">{arrow}</span> {formatVariationTenths(tenths)}{" "}
      <span className="sr-only">({word}) </span>
      {m.variation.versus}
    </span>
  );
}

/** Cardul nu lărgește coloana grilei când cifra e lungă (o sumă mare pe telefon): se rupe, nu depășește ecranul. */
const CARD_FIT = "min-w-0 [&_[data-value]]:[overflow-wrap:anywhere]";

type KpiTone = "cyan" | "green" | "indigo" | "peach";

/** Cardul de indicator al unui raport sau al Panoului: cifra mare, detaliul de sub ea și, opțional, legătura spre raport. */
export function Indicator({
  label,
  value,
  detail,
  tone = "indigo",
  href,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  tone?: KpiTone;
  href?: string;
}) {
  const content = <KpiContent label={label} value={value} detail={detail} />;
  if (href) {
    return (
      <Link
        href={href}
        className={cn(kpiCardVariants({ tone, interactive: true }), CARD_FIT)}
        data-indicator
      >
        {content}
      </Link>
    );
  }
  return (
    <div className={cn(kpiCardVariants({ tone }), CARD_FIT)} data-indicator>
      {content}
    </div>
  );
}

/** Legătura de descărcare CSV pentru Excel; adresa poartă doar raportul și filtrele (nicio dată personală). */
export function ExportLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={buttonVariants({ variant: "outline" })}
      data-report-export
    >
      {m.export.csv}
    </Link>
  );
}
