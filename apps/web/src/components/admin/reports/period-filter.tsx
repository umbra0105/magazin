import Link from "next/link";
import { REPORT_PRESETS } from "@ecom/core";
import { Button, Input, Label, filterChipClass, cn } from "@ecom/ui";
import type { ParsedPeriod } from "@/lib/report-params";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports;

/**
 * Filtrul de perioadă al unui raport (componentă de server, formular GET fără JavaScript): presetări ca legături și un interval liber.
 * Păstrează ceilalți parametri ai paginii (`keep`), dar nu pagina. Eroarea de interval se arată sub formular, cu focus pe prima dată.
 */
export function PeriodFilter({
  basePath,
  parsed,
  keep = {},
  timeZone,
}: {
  basePath: string;
  parsed: ParsedPeriod;
  keep?: Record<string, string>;
  timeZone: string;
}) {
  const hrefFor = (preset: string): string => {
    const search = new URLSearchParams({ ...keep, perioada: preset });
    return `${basePath}?${search.toString()}`;
  };
  return (
    <section aria-label={m.period.label} className="flex flex-col gap-3" data-report-filter>
      <nav aria-label={m.period.label} className="flex flex-wrap gap-2">
        {REPORT_PRESETS.map((preset) => (
          <Link
            key={preset}
            href={hrefFor(preset)}
            aria-current={parsed.preset === preset ? "true" : undefined}
            className={cn(
              filterChipClass,
              "min-h-11 md:min-h-8",
              parsed.preset === preset && "bg-surface-hover font-semibold text-ink",
            )}
          >
            {m.period.presets[preset]}
          </Link>
        ))}
      </nav>
      <form method="get" action={basePath} noValidate className="flex flex-wrap items-end gap-3">
        <fieldset className="contents">
          <legend className="sr-only">{m.period.customLegend}</legend>
          {Object.entries(keep).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="report-from">{m.period.from}</Label>
            <Input
              id="report-from"
              name="de"
              defaultValue={parsed.from}
              maxLength={10}
              placeholder={m.period.format}
              autoComplete="off"
              aria-invalid={parsed.error ? true : undefined}
              aria-describedby={parsed.error ? "report-period-error" : undefined}
              className="w-40"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="report-to">{m.period.to}</Label>
            <Input
              id="report-to"
              name="pana"
              defaultValue={parsed.to}
              maxLength={10}
              placeholder={m.period.format}
              autoComplete="off"
              aria-invalid={parsed.error ? true : undefined}
              className="w-40"
            />
          </div>
          <Button type="submit" variant="outline">
            {m.period.apply}
          </Button>
        </fieldset>
      </form>
      {parsed.error && (
        <p
          id="report-period-error"
          role="alert"
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {parsed.error === "tooLong" ? m.period.tooLong : m.period.invalid}
        </p>
      )}
      <p className="text-label text-ink-secondary">{m.period.timeZoneNote(timeZone)}</p>
    </section>
  );
}
