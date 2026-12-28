import type { Metadata } from "next";
import { can } from "@ecom/core";
import { EmptyState, RowHeader, TBody, THead, Table, Td, Th, Tr } from "@ecom/ui";
import { FeedCategoryRow } from "@/components/admin/feed/feed-category-row";
import { FeedHeader } from "@/components/admin/feed/feed-header";
import { requireAdmin } from "@/lib/admin-page";
import { getFeedAdmin } from "@/lib/feed-admin";
import { PhoneSheetControl } from "@/components/admin/phone/phone-sheet-control";
import { getMessages } from "@/messages";

const m = getMessages().admin.feed;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Indentarea după nivel, din spațierea de bază (nu valori scrise în componentă). */
const INDENT = ["ps-0", "ps-4", "ps-8", "ps-12", "ps-16"] as const;
const indent = (depth: number): string => INDENT[Math.min(depth, INDENT.length - 1)] ?? "ps-0";

/** «Feed Merchant» → «Categorii Google»: corespondența categoriilor cu taxonomia Google, cu moștenire de la părinte (docs/17 §13c). */
export default async function FeedCategoriesPage() {
  const subject = await requireAdmin({ permission: "marketing.read", feature: "merchantFeed" });
  const admin = getFeedAdmin();
  const [rows, overview] = await Promise.all([
    admin.listCategoryMappings(subject),
    admin.overview(subject),
  ]);
  const canManage = can(subject, "marketing.manage");

  return (
    <div className="flex flex-col gap-6">
      <FeedHeader
        active="categories"
        excludedCount={overview.excludedCount}
        warningsCount={overview.barcodeWarningCount}
        canManage={canManage}
      />
      <p className="max-w-3xl text-body text-ink-secondary">{m.categories.help}</p>
      {rows.length === 0 ? (
        <EmptyState title={m.categories.empty.title} description={m.categories.empty.description} />
      ) : (
        <Table stacked="rows" aria-label={m.categories.listLabel}>
          <THead>
            <Tr>
              <Th>{m.categories.columns.category}</Th>
              <Th>{m.categories.columns.google}</Th>
            </Tr>
          </THead>
          <TBody>
            {rows.map((row) => (
              <Tr key={row.id} data-feed-category-row={row.id}>
                <RowHeader stack="title">
                  <span className={`block font-medium ${indent(row.depth)}`}>{row.name}</span>
                  <span
                    className={`mt-1 block truncate text-label font-normal text-ink-secondary ${indent(row.depth)}`}
                    title={row.path}
                  >
                    {row.path}
                  </span>
                </RowHeader>
                <Td stack="end" className="relative z-10">
                  <PhoneSheetControl
                    label={m.categories.field(row.name)}
                    title={row.name}
                    trigger={row.own ?? row.inherited ?? m.categories.placeholder}
                  >
                    <FeedCategoryRow
                      categoryId={row.id}
                      name={row.name}
                      own={row.own}
                      inherited={row.inherited}
                      canSave={canManage}
                    />
                  </PhoneSheetControl>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
