import type { Metadata } from "next";
import Link from "next/link";
import {
  LATE_SHIPMENT_KINDS,
  lateShipmentsTable,
  listLateShipments,
  type LateShipmentKind,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { Button, Label, Select } from "@ecom/ui";
import { PageHeader } from "@/components/admin/page-header";
import { ExportLink, Indicator } from "@/components/admin/reports/report-bits";
import { ReportTableView } from "@/components/admin/reports/report-table-view";
import { requireAdmin } from "@/lib/admin-page";
import { cellText, columnLabel } from "@/lib/report-cells";
import { one, type SearchParams } from "@/lib/report-params";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports;

export const metadata: Metadata = { title: m.late.title };
export const dynamic = "force-dynamic";

const BASE = "/admin/rapoarte/colete-intarziate";

/**
 * «Colete întârziate»: expedieri neridicate sau nelivrate peste pragul `shipping.lateAfterWorkdays` (zile lucrătoare, calendarul
 * rezervărilor). Doar citire din datele sincronizate; fără date personale. Cere `reports.read`.
 */
export default async function LateShipmentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "reports.read" });
  const params = await searchParams;
  const settings = getSettings();
  const [regional, shipping] = await Promise.all([
    settings.getGroup("regional"),
    settings.getGroup("shipping"),
  ]);
  const kind = LATE_SHIPMENT_KINDS.find((k) => k === one(params["fel"])) as
    LateShipmentKind | undefined;
  const carrier = one(params["curier"])?.trim() || undefined;
  const late = {
    timeZone: regional.timezone,
    nonWorkingDates: regional.nonWorkingDates,
    lateAfterWorkdays: shipping.lateAfterWorkdays,
  };
  let all = null;
  let failed = false;
  try {
    all = await listLateShipments(getDb(), subject, late, new Date());
  } catch {
    failed = true;
  }
  const carriers = [...new Set((all ?? []).map((row) => row.carrier))].sort((a, b) =>
    a.localeCompare(b, "ro"),
  );
  const rows = (all ?? []).filter(
    (row) => (!kind || row.kind === kind) && (!carrier || row.carrier === carrier),
  );
  const table = lateShipmentsTable(rows, regional.timezone);
  const hrefByNumber = new Map(rows.map((row) => [row.orderNumber, row.href] as const));
  const exportSearch = new URLSearchParams({ raport: "late" });
  if (kind) exportSearch.set("fel", kind);
  if (carrier) exportSearch.set("curier", carrier);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.late.title}
        description={m.late.description}
        notes={[m.late.threshold(shipping.lateAfterWorkdays)]}
      />
      {failed && (
        <p
          role="alert"
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {m.loadFailed}
        </p>
      )}
      {all && (
        <>
          <section
            aria-label={m.late.title}
            className="grid grid-cols-2 gap-3 lg:grid-cols-4"
            data-report-cards
          >
            <Indicator
              label={m.late.title}
              value={all.length.toLocaleString(regional.locale)}
              tone="peach"
            />
            {LATE_SHIPMENT_KINDS.map((k) => (
              <Indicator
                key={k}
                label={m.late.kinds[k]}
                value={all.filter((row) => row.kind === k).length.toLocaleString(regional.locale)}
                tone="indigo"
              />
            ))}
          </section>
          <form method="get" action={BASE} noValidate className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="late-kind">{m.late.filters.kind}</Label>
              <Select id="late-kind" name="fel" defaultValue={kind ?? ""}>
                <option value="">{m.late.filters.all}</option>
                {LATE_SHIPMENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {m.late.kinds[k]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="late-carrier">{m.late.filters.carrier}</Label>
              <Select id="late-carrier" name="curier" defaultValue={carrier ?? ""}>
                <option value="">{m.late.filters.all}</option>
                {carriers.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="outline">
              {m.late.filters.apply}
            </Button>
          </form>
          <div className="flex justify-end">
            <ExportLink href={`/api/admin/rapoarte/export?${exportSearch.toString()}`} />
          </div>
          <ReportTableView
            table={table}
            caption={m.late.title}
            emptyText={m.late.empty}
            columnLabel={(key) => columnLabel(key, "late")}
            cellText={(column, cell) => {
              if (column.key === "orderNumber" && typeof cell === "string") {
                const href = hrefByNumber.get(cell);
                return href ? (
                  <Link href={href} className="font-medium underline">
                    {cell}
                  </Link>
                ) : (
                  cell
                );
              }
              return cellText(column, cell, {
                report: "late",
                currency: regional.currency,
                locale: regional.locale,
                mode: "screen",
              });
            }}
          />
        </>
      )}
    </div>
  );
}
