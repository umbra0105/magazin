import { TBody, THead, Table, Td, Th, Tr } from "@ecom/ui";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports.dashboard.chart;

export interface ChartPoint {
  day: string;
  sales: number;
}

const WIDTH = 640;
const HEIGHT = 200;
const PAD_X = 8;
const PAD_TOP = 12;
const PAD_BOTTOM = 20;

/**
 * Graficul vânzărilor pe zile (docs/17 §2.3 și §4): linia principală în culoarea `--chart-line` cu umplere în degrade (18% → 0), linia
 * perioadei anterioare PUNCTATĂ în `--chart-prev` (diferența nu stă doar în culoare). Descriere text pentru cititoare de ecran și un tabel
 * alternativ accesibil (`<details>`). Doar cu `reports.financial`: componenta primește sumele doar dacă utilizatorul le poate vedea.
 * Componentă de server: nu rulează JavaScript în browser.
 */
export function SalesChart({
  current,
  previous,
  money,
  titleHidden = false,
}: {
  current: readonly ChartPoint[];
  previous: readonly ChartPoint[];
  money: (minor: number) => string;
  /** În «Acasă» titlul îl spune deja cardul; rămâne pentru cititoarele de ecran. */
  titleHidden?: boolean;
}) {
  const days = current.length;
  const realMax = Math.max(0, ...current.map((p) => p.sales), ...previous.map((p) => p.sales));
  const maxValue = Math.max(1, realMax);
  const x = (index: number) =>
    days <= 1 ? WIDTH / 2 : PAD_X + (index * (WIDTH - 2 * PAD_X)) / (days - 1);
  const y = (value: number) => PAD_TOP + (HEIGHT - PAD_TOP - PAD_BOTTOM) * (1 - value / maxValue);
  const line = (points: readonly ChartPoint[]) =>
    points
      .map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(p.sales).toFixed(1)}`)
      .join(" ");
  const area = `${line(current)} L${x(days - 1).toFixed(1)} ${y(0).toFixed(1)} L${x(0).toFixed(1)} ${y(0).toFixed(1)} Z`;
  const total = current.reduce((sum, p) => sum + p.sales, 0);
  const best = current.reduce<ChartPoint>(
    (a, b) => (b.sales > a.sales ? b : a),
    current[0] ?? { day: "", sales: 0 },
  );
  const description = m.description(money(total), money(best.sales), best.day);
  return (
    <figure className="flex flex-col gap-2" data-sales-chart>
      <figcaption className={titleHidden ? "sr-only" : "text-section"}>{m.title}</figcaption>
      <p className="text-label tabular-nums text-ink-secondary" aria-hidden="true">
        {money(realMax)}
      </p>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={m.title}
        aria-describedby="sales-chart-description"
        className="h-28 w-full md:h-48"
      >
        <defs>
          <linearGradient id="sales-chart-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--chart-line)" stopOpacity="0.18" />
            <stop offset="1" stopColor="var(--chart-line)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line
          x1={PAD_X}
          x2={WIDTH - PAD_X}
          y1={y(0)}
          y2={y(0)}
          className="stroke-line-subtle"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        {days > 1 && <path d={area} fill="url(#sales-chart-fill)" />}
        {previous.length > 1 && (
          <path
            d={line(previous)}
            fill="none"
            className="stroke-chart-prev"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            strokeDasharray="4 4"
            data-chart-previous
          />
        )}
        <path
          d={line(current)}
          fill="none"
          className="stroke-chart-line"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          data-chart-current
        />
      </svg>
      <ul className="flex flex-wrap gap-4 text-label text-ink-secondary">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="inline-block h-0.5 w-6 bg-chart-line" />
          {m.current}
        </li>
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-block w-6 border-t-2 border-dotted border-chart-prev"
          />
          {m.previous}
        </li>
      </ul>
      <p id="sales-chart-description" className="sr-only">
        {description}
      </p>
      <details className="text-body">
        <summary className="cursor-pointer text-label text-ink-secondary">{m.showTable}</summary>
        <Table aria-label={m.tableCaption} compact>
          <THead>
            <Tr>
              <Th>{m.day}</Th>
              <Th numeric>{m.sales}</Th>
              <Th numeric>{m.previousSales}</Th>
            </Tr>
          </THead>
          <TBody>
            {current.map((point, index) => (
              <Tr key={point.day}>
                <Td>{point.day}</Td>
                <Td numeric>{money(point.sales)}</Td>
                <Td numeric>{previous[index] ? money(previous[index].sales) : ""}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </details>
    </figure>
  );
}
