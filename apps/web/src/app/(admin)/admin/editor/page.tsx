import type { Metadata } from "next";
import Link from "next/link";
import { PanelTop, PencilRuler, Store } from "lucide-react";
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
import { EnableStoreEditing } from "@/components/admin/editor/enable-store-editing";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getPageService } from "@/lib/cms-admin";
import { STORE_EDITING_PATH } from "@/lib/editor-paths";
import { getMessages } from "@/messages";

const m = getMessages().admin.siteEditor;
const pagesText = getMessages().admin.content.pages;
const store = getMessages().admin.storeEditor;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** «Editor pe site»: paginile care se pot edita direct pe ele (cere `content.read`). */
export default async function SiteEditorPages({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const fromOtherPage = (await searchParams)["alta"] === "1";
  const subject = await requireAdmin({ permission: "content.read" });
  const pages = await getPageService().list(subject);
  const canWrite = can(subject, "content.write");
  const hasHome = pages.some((page) => page.key === HOME_PAGE_KEY);

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <PageHeader
        title={m.title}
        count={pages.length}
        description={m.description}
        notes={[...(fromOtherPage ? [m.otherPage] : []), ...(canWrite ? [] : [m.readOnly])]}
      />
      {canWrite ? (
        <div className="flex flex-wrap items-center gap-3">
          <EnableStoreEditing />
          {/* rută care pune cookie-ul și redirecționează: navigare completă, nu Link */}
          <a
            href={`${STORE_EDITING_PATH}?cale=/`}
            className={buttonVariants({ variant: "outline" })}
          >
            <Store aria-hidden="true" className="size-4" />
            {m.openStore}
          </a>
          <p className="text-body text-ink-secondary">{m.openStoreHelp}</p>
        </div>
      ) : null}
      <div
        data-store-editor-entry
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-subtle p-3"
      >
        <div className="flex min-w-0 flex-col">
          <h2 className="text-section">{store.title}</h2>
          <p className="text-body text-ink-secondary">{store.entryHelp}</p>
        </div>
        <Link href="/admin/editor/magazin" className={buttonVariants({ variant: "outline" })}>
          <PanelTop aria-hidden="true" className="size-4" />
          {store.entryOpen}
        </Link>
      </div>
      {!hasHome && canWrite ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-subtle p-3">
          <p className="text-body">{pagesText.createHomeHelp}</p>
          <CreateHomeButton label={m.createHome} toEditor />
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
              <Th>
                <span className="sr-only">{m.open}</span>
              </Th>
            </Tr>
          </THead>
          <TBody>
            {pages.map((page) => {
              const home = page.key === HOME_PAGE_KEY;
              const name = home ? m.homeName : page.title;
              return (
                <Tr key={page.id} data-editor-row={home ? "home" : page.slug}>
                  <RowHeader stack="title">
                    <span className="flex flex-wrap items-center gap-2">
                      {name}
                      {home ? <Badge variant="info">{pagesText.homeBadge}</Badge> : null}
                    </span>
                  </RowHeader>
                  <Td priority="secondary" stack="meta" className="whitespace-nowrap">
                    {home ? "/" : `/${page.slug}`}
                  </Td>
                  <Td stack="badge">
                    <PageStatus status={page.status} unpublished={page.hasUnpublishedChanges} />
                  </Td>
                  <Td stack="meta" className="text-right">
                    <Link
                      href={`/admin/editor/${page.id}`}
                      aria-label={m.openNamed(name)}
                      className={buttonVariants({ variant: "outline" })}
                    >
                      <PencilRuler aria-hidden="true" className="size-4" />
                      {m.open}
                    </Link>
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
