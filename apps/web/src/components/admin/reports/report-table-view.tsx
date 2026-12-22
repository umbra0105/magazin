import Link from "next/link";
import type { ReactNode } from "react";
import type { ReportCell, ReportColumn, ReportTable } from "@ecom/core";
import { EmptyState, Pagination, TBody, THead, Table, Td, Th, Tr } from "@ecom/ui";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports;

const NOWRAP = new Set(["period", "startedAt", "orderNumber", "awb", "sku"]);
const NUMERIC = new Set<ReportColumn["kind"]>(["int", "money", "quantity", "tenths"]);

/**
 * Tabelul unui raport (componentă de server): antet din etichetele date, rânduri, rând de total și paginare pe server. Tabelul se
 * derulează orizontal în propria regiune pe telefon (`Table`), nu lărgește pagina. Starea goală e un mesaj, nu un tabel gol.
 * Textul fiecărei celule vine de la apelant (`cellText`), care știe moneda, limba și etichetele codurilor.
 */
export function ReportTableView({
  table,
  caption,
  columnLabel,
  cellText,
  hrefFor,
  emptyText,
  totalLabel = m.table.totals,
}: {
  table: ReportTable;
  caption: string;
  columnLabel: (key: string) => string;
  cellText: (column: ReportColumn, cell: ReportCell) => ReactNode;
  /** Adresa unei pagini; lipsă = fără paginare. */
  hrefFor?: (page: number) => string;
  emptyText?: string;
  totalLabel?: string;
}) {
  if (table.rows.length === 0) {
    return <EmptyState title={emptyText ?? m.empty} />;
  }
  const pageCount = Math.max(1, Math.ceil(table.total / Math.max(table.pageSize, 1)));
  return (
    <div className="flex flex-col gap-3" data-report-table>
      <Table aria-label={caption} scrollLabel={caption} compact>
        <THead>
          <Tr>
            {table.columns.map((column) => (
              <Th key={column.key} numeric={NUMERIC.has(column.kind)}>
                {columnLabel(column.key)}
              </Th>
            ))}
          </Tr>
        </THead>
        <TBody>
          {table.rows.map((row, index) => (
            <Tr key={index} data-report-row>
              {table.columns.map((column) => (
                <Td
                  key={column.key}
                  numeric={NUMERIC.has(column.kind)}
                  className={NOWRAP.has(column.key) ? "whitespace-nowrap" : undefined}
                >
                  {cellText(column, row[column.key] ?? null)}
                </Td>
              ))}
            </Tr>
          ))}
          {table.totals && (
            <Tr data-report-total className="font-semibold">
              {table.columns.map((column, index) => (
                <Td key={column.key} numeric={NUMERIC.has(column.kind)}>
                  {index === 0 ? totalLabel : cellText(column, table.totals?.[column.key] ?? null)}
                </Td>
              ))}
            </Tr>
          )}
        </TBody>
      </Table>
      <p className="text-label text-ink-secondary">{m.table.rows(table.total)}</p>
      {hrefFor && pageCount > 1 && (
        <Pagination
          label={m.table.pagination.label}
          page={table.page}
          pageCount={pageCount}
          hrefFor={hrefFor}
          previousLabel={m.table.pagination.previous}
          nextLabel={m.table.pagination.next}
          pageLabel={m.table.pagination.page}
          summary={m.table.pagination.summary}
          renderLink={({ children, ...props }) => (
            <Link {...props} href={props.href}>
              {children}
            </Link>
          )}
        />
      )}
    </div>
  );
}
