import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export type SegmentTone = "ok" | "low" | "out" | "neutral";

export interface Segment {
  key: string;
  /** Eticheta din legendă (ex. «În stoc»). */
  label: string;
  /** Numărul de elemente din segment (≥ 0). */
  value: number;
  tone: SegmentTone;
}

/** Culorile segmentelor (docs/17 §2.3): în stoc, stoc mic, epuizat, neutru. */
const TONE: Record<SegmentTone, string> = {
  ok: "bg-chart-1",
  low: "bg-chart-2",
  out: "bg-chart-3",
  neutral: "bg-chart-5",
};

export interface SegmentedBarProps {
  segments: readonly Segment[];
  /** Eticheta barei pentru cititoarele de ecran (legenda dedesubt are cifrele). */
  label: string;
  /** Formatarea numerelor din legendă (implicit cu separatorul românesc de mii). */
  formatValue?: (value: number) => string;
  className?: string;
  /** `ring`: inel cu legenda alături (cardul «Stoc» din Panou); implicit bară cu legenda dedesubt. */
  shape?: "bar" | "ring";
  /** Ce stă în mijlocul inelului (o cifră cu explicația ei). */
  center?: ReactNode;
}

/** Culorile aceluiași segment, ca linie de inel. */
const RING_TONE: Record<SegmentTone, string> = {
  ok: "stroke-chart-1",
  low: "stroke-chart-2",
  out: "stroke-chart-3",
  neutral: "stroke-chart-5",
};

/** Raza care face circumferința cercului egală cu 100: lungimile segmentelor sunt direct procente. */
const RING_RADIUS = 100 / (2 * Math.PI);

const defaultFormat = (value: number): string => value.toLocaleString("ro-RO");

/** Segmentele cu valoare pozitivă, în ordinea dată; partea fiecăruia din bară (0–1). */
export function segmentShares(
  segments: readonly Segment[],
): Array<{ segment: Segment; share: number }> {
  const visible = segments.filter((segment) => Number.isFinite(segment.value) && segment.value > 0);
  const total = visible.reduce((sum, segment) => sum + segment.value, 0);
  return visible.map((segment) => ({ segment, share: total === 0 ? 0 : segment.value / total }));
}

/**
 * Bara de stoc segmentată (docs/17 §3): bară de 6 px cu rază pill, segmente în culorile din §2.3, legendă dedesubt cu punct și
 * număr (starea nu se transmite doar prin culoare). Bara e o imagine pentru cititoarele de ecran (`role="img"` cu rezumatul
 * în `aria-label`); legenda e text real. Cu `shape="ring"` aceleași segmente sunt un inel.
 */
export function SegmentedBar({
  segments,
  label,
  formatValue = defaultFormat,
  className,
  shape = "bar",
  center,
}: SegmentedBarProps) {
  const shares = segmentShares(segments);
  const summary = `${label}: ${segments.map((s) => `${s.label} ${formatValue(s.value)}`).join(", ")}`;
  if (shape === "ring") {
    let offset = 0;
    return (
      <div className={cn("flex flex-wrap items-center gap-x-6 gap-y-3", className)}>
        <div className="relative size-32 shrink-0">
          <svg viewBox="0 0 36 36" role="img" aria-label={summary} className="size-full -rotate-90">
            <circle
              cx="18"
              cy="18"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="3.5"
              className="stroke-surface-hover"
            />
            {shares.map(({ segment, share }) => {
              // un mic gol între segmente, doar când sunt mai multe
              const length = Math.max(0.5, share * 100 - (shares.length > 1 ? 1 : 0));
              const start = offset;
              offset += share * 100;
              return (
                <circle
                  key={segment.key}
                  data-segment={segment.key}
                  cx="18"
                  cy="18"
                  r={RING_RADIUS}
                  fill="none"
                  strokeWidth="3.5"
                  strokeDasharray={`${length} ${100 - length}`}
                  strokeDashoffset={-start}
                  className={RING_TONE[segment.tone]}
                />
              );
            })}
          </svg>
          {center ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              {center}
            </div>
          ) : null}
        </div>
        <ul className="flex min-w-40 flex-1 flex-col gap-1 text-label text-ink-secondary">
          {segments.map((segment) => (
            <li key={segment.key} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={cn("size-2 shrink-0 rounded-sm", TONE[segment.tone])}
              />
              <span className="min-w-0 flex-1">{segment.label}</span>
              <span className="tabular-nums font-medium text-ink">
                {formatValue(segment.value)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div
        role="img"
        aria-label={summary}
        className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-surface-hover"
      >
        {shares.map(({ segment, share }) => (
          <div
            key={segment.key}
            data-segment={segment.key}
            className={cn("h-full", TONE[segment.tone])}
            style={{ flexGrow: share }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-label text-ink-secondary">
        {segments.map((segment) => (
          <li key={segment.key} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn("size-1.5 shrink-0 rounded-full", TONE[segment.tone])}
            />
            <span>{segment.label}</span>
            <span className="tabular-nums text-ink">{formatValue(segment.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
