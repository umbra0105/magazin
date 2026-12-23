import type { OblioStockSuccess } from "@ecom/core";
import { getMessages } from "@/messages";

const m = getMessages().admin.inventory.oblioStock;

/** Cât din lista produselor fără stoc din Oblio se desenează; totalul se vede în titlu. */
const SHOWN = 300;

export function OblioMissingList({
  missing,
  total,
}: {
  missing: OblioStockSuccess["missing"];
  total: number;
}) {
  // întâi cele care aveau deja stoc din Oblio: sunt cele de verificat
  const rows = [...missing]
    .sort((a, b) => (b.hadStock ? 1 : 0) - (a.hadStock ? 1 : 0) || a.sku.localeCompare(b.sku))
    .slice(0, SHOWN);
  return (
    <section aria-labelledby="oblio-missing" className="flex flex-col gap-3">
      <h2 id="oblio-missing" className="text-section">
        {m.missing.heading(total)}
      </h2>
      <p className="text-body text-ink-secondary">{m.missing.help}</p>
      {rows.length === 0 ? (
        <p className="text-body" data-oblio-missing-none>
          {m.missing.none}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg bg-surface-subtle">
          <table className="w-full text-left text-body" data-oblio-missing>
            <thead className="text-label text-ink-secondary">
              <tr>
                {[m.missing.sku, m.missing.product, m.missing.reason, m.missing.current].map(
                  (text) => (
                    <th key={text} scope="col" className="px-3 py-2">
                      {text}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.variantId} data-oblio-missing-sku={row.sku}>
                  <td className="whitespace-nowrap px-3 py-2">{row.sku}</td>
                  <td className="px-3 py-2">{row.label}</td>
                  <td className="px-3 py-2">
                    {m.missing.reasons[row.reason] ?? row.reason}
                    {row.hadStock && (
                      <span className="block text-label text-tone-problem-fg">
                        {m.missing.hadStock}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">{row.current ?? m.missing.noStock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > rows.length && (
        <p className="text-label text-ink-secondary">{m.missing.more(rows.length, total)}</p>
      )}
    </section>
  );
}

export interface OblioHistoryRow {
  id: string;
  when: string;
  who: string | null;
  source: string;
  simulated: boolean;
  changed: number | null;
  unchanged: number | null;
}

export function OblioStockHistory({ rows }: { rows: readonly OblioHistoryRow[] }) {
  return (
    <section aria-labelledby="oblio-history" className="flex flex-col gap-3">
      <h2 id="oblio-history" className="text-section">
        {m.history.heading}
      </h2>
      {rows.length === 0 ? (
        <p className="text-body">{m.history.empty}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg bg-surface-subtle">
          <table className="w-full text-left text-body" data-oblio-history>
            <thead className="text-label text-ink-secondary">
              <tr>
                {[m.history.when, m.history.source, m.history.who, m.history.result].map((text) => (
                  <th key={text} scope="col" className="px-3 py-2">
                    {text}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} data-snapshot={row.id}>
                  <td className="whitespace-nowrap px-3 py-2">{row.when}</td>
                  <td className="px-3 py-2">
                    {row.simulated ? m.history.demo : (m.history.sources[row.source] ?? row.source)}
                  </td>
                  <td className="px-3 py-2">{row.who ?? "—"}</td>
                  <td className="px-3 py-2">{m.history.changed(row.changed, row.unchanged)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
