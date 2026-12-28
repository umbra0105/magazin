import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_VIEWS, can, type ContactView } from "@ecom/core";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Label,
  RowHeader,
  VIEW_LIST_CLASS,
  TBody,
  THead,
  Table,
  Td,
  Th,
  Tr,
  buttonVariants,
  tabClass,
} from "@ecom/ui";
import { CONTACT_STATUS_VARIANT } from "@/components/admin/contact/status";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getContactService } from "@/lib/contact";
import { formatDateTime } from "@/lib/format-date";
import { getSettings } from "@/lib/services";
import { FilterBar } from "@/components/admin/filter-bar";
import { getMessages } from "@/messages";

const m = getMessages().admin.contact;
const BASE = "/admin/continut/mesaje";
const PARAM: Readonly<Record<ContactView, string>> = {
  all: "toate",
  new: "noi",
  read: "citite",
  resolved: "rezolvate",
  spam: "spam",
};

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

const href = (view: ContactView, q: string, page = 1): string => {
  const query = new URLSearchParams();
  if (view !== "all") query.set("vedere", PARAM[view]);
  if (q !== "") query.set("q", q);
  if (page > 1) query.set("pagina", String(page));
  const text = query.toString();
  return text === "" ? BASE : `${BASE}?${text}`;
};

/** Căsuța mesajelor de contact. Cere `contact.read` (date personale); lista nu poartă textul mesajelor. */
export default async function ContactMessagesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "contact.read" });
  const params = await searchParams;
  const view = CONTACT_VIEWS.find((v) => PARAM[v] === one(params["vedere"])) ?? "all";
  const q = one(params["q"]).trim().slice(0, 120);
  const settings = getSettings();
  const [list, contact, regional] = await Promise.all([
    getContactService().list(subject, { view, q, page: one(params["pagina"]) || 1 }),
    settings.getGroup("contact"),
    settings.getGroup("regional"),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.title}
        count={list.total}
        description={m.description(contact.retentionDays)}
        notes={can(subject, "contact.write") ? [] : [m.readOnly]}
      />
      <nav aria-label={m.viewsLabel} className={VIEW_LIST_CLASS}>
        {CONTACT_VIEWS.map((item) => (
          <Link
            key={item}
            href={href(item, q)}
            aria-current={item === view ? "page" : undefined}
            className={tabClass(item === view)}
          >
            {item === "new" ? m.views.new(list.newCount) : m.views[item]}
          </Link>
        ))}
      </nav>
      <form action={BASE}>
        {view !== "all" ? <input type="hidden" name="vedere" value={PARAM[view]} /> : null}
        <FilterBar
          count={0}
          search={
            <>
              <Label htmlFor="contact-q">{m.searchLabel}</Label>
              <Input
                id="contact-q"
                name="q"
                defaultValue={q}
                maxLength={120}
                autoComplete="off"
                enterKeyHint="search"
              />
            </>
          }
          submit={
            <Button type="submit" variant="outline">
              {m.search}
            </Button>
          }
          reset={
            q !== "" ? (
              <Link href={href(view, "")} className={buttonVariants({ variant: "ghost" })}>
                {m.reset}
              </Link>
            ) : null
          }
        />
      </form>
      {list.rows.length === 0 ? (
        q !== "" || view !== "all" ? (
          <p className="text-body text-ink-secondary">{m.empty.filtered}</p>
        ) : (
          <EmptyState title={m.empty.title} description={m.empty.description} />
        )
      ) : (
        <Table stacked="rows" aria-label={m.listLabel}>
          <THead>
            <Tr>
              <Th>{m.columns.sender}</Th>
              <Th>{m.columns.status}</Th>
              <Th>{m.columns.subject}</Th>
              <Th priority="secondary">{m.columns.received}</Th>
            </Tr>
          </THead>
          <TBody>
            {list.rows.map((row) => (
              <Tr key={row.id} data-message-row={row.email}>
                <RowHeader stack="title">
                  <Link
                    href={`${BASE}/${row.id}`}
                    prefetch={false}
                    className={`block break-words rounded text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${row.status === "new" ? "font-semibold" : "font-normal"}`}
                  >
                    {row.name}
                  </Link>
                  <span className="block break-all text-label font-normal text-ink-secondary max-md:hidden">
                    {row.email}
                  </span>
                </RowHeader>
                <Td stack="badge">
                  <Badge variant={CONTACT_STATUS_VARIANT[row.status]} dot data-message-status>
                    {m.status[row.status]}
                  </Badge>
                </Td>
                <Td className="min-w-0 flex-1 break-words max-md:truncate">
                  {row.subject ?? <span className="text-ink-secondary">{m.noSubject}</span>}
                </Td>
                <Td priority="secondary" className="whitespace-nowrap">
                  {formatDateTime(row.createdAt, regional.locale, regional.timezone)}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      {list.pageCount > 1 ? (
        <nav
          aria-label={m.pagination.label}
          className="flex items-center justify-between gap-3 text-body"
        >
          {list.page > 1 ? (
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={href(view, q, list.page - 1)}
            >
              {m.pagination.previous}
            </Link>
          ) : (
            <span />
          )}
          <span className="tabular-nums text-ink-secondary">
            {m.pagination.of(list.page, list.pageCount)}
          </span>
          {list.page < list.pageCount ? (
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={href(view, q, list.page + 1)}
            >
              {m.pagination.next}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
