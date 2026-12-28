import type { Metadata } from "next";
import Link from "next/link";
import { HOME_PAGE_KEY, can } from "@ecom/core";
import {
  Badge,
  EmptyState,
  RowHeader,
  TBody,
  THead,
  Table,
  Td,
  Th,
  Tr,
  buttonVariants,
} from "@ecom/ui";
import { CreateHomeButton } from "@/components/admin/content/create-home-button";
import { PageStatus } from "@/components/admin/content/page-status";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getPageService } from "@/lib/cms-admin";
import { formatDateTime } from "@/lib/format-date";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.content.pages;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Paginile de conținut (Faza 16a): pagina de start prima, apoi după ultima modificare. Cer `content.read`. */
export default async function ContentPagesPage() {
  const subject = await requireAdmin({ permission: "content.read" });
  const [pages, regional] = await Promise.all([
    getPageService().list(subject),
    getSettings().getGroup("regional"),
  ]);
  const canWrite = can(subject, "content.write");
  const hasHome = pages.some((page) => page.key === HOME_PAGE_KEY);

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={m.title}
        count={pages.length}
        description={m.description}
        notes={canWrite ? [] : [m.readOnly]}
      />
      {canWrite && (
        <div className="flex flex-wrap justify-end gap-2">
          <Link href="/admin/continut/pagini/nou" className={buttonVariants()}>
            {m.create}
          </Link>
        </div>
      )}
      {!hasHome && canWrite ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-subtle p-3">
          <p className="text-body">{m.createHomeHelp}</p>
          <CreateHomeButton label={m.createHome} />
        </div>
      ) : null}
      {pages.length === 0 ? (
        <EmptyState title={m.empty} />
      ) : (
        <Table stacked="rows" aria-label={m.listLabel}>
          <THead>
            <Tr>
              <Th>{m.columns.title}</Th>
              <Th priority="secondary">{m.columns.address}</Th>
              <Th>{m.columns.status}</Th>
              <Th priority="secondary">{m.columns.updated}</Th>
            </Tr>
          </THead>
          <TBody>
            {pages.map((page) => {
              const home = page.key === HOME_PAGE_KEY;
              const address = home ? "/" : `/${page.slug}`;
              return (
                <Tr key={page.id} data-page-row={home ? "home" : page.slug}>
                  <RowHeader stack="title">
                    <span className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/continut/pagini/${page.id}`}
                        className="rounded-sm text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      >
                        {page.title}
                      </Link>
                      {home ? <Badge variant="info">{m.homeBadge}</Badge> : null}
                    </span>
                  </RowHeader>
                  <Td priority="secondary" stack="meta" className="whitespace-nowrap">
                    {address}
                  </Td>
                  <Td stack="badge">
                    <PageStatus status={page.status} unpublished={page.hasUnpublishedChanges} />
                  </Td>
                  <Td priority="secondary" className="whitespace-nowrap">
                    {formatDateTime(page.updatedAt, regional.locale, regional.timezone)}
                  </Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      )}
    </div>
  );
}
