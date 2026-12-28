import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@ecom/core";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Label,
  RowHeader,
  Select,
  TBody,
  THead,
  Table,
  Td,
  Th,
  Tr,
  buttonVariants,
} from "@ecom/ui";
import { PageHeader } from "@/components/admin/page-header";
import { MoveWorkButtons } from "@/components/admin/portfolio/move-work-buttons";
import { requireAdmin } from "@/lib/admin-page";
import { mediaThumbs } from "@/lib/banner-admin";
import { getPortfolioService } from "@/lib/cms-admin";
import { FilterBar } from "@/components/admin/filter-bar";
import { getMessages } from "@/messages";

const m = getMessages().admin.portfolio;
const BASE = "/admin/continut/lucrari";

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

/** Lucrările din portofoliu. Cere `content.read` și funcția `portfolio`. */
export default async function PortfolioWorksPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "content.read", feature: "portfolio" });
  const params = await searchParams;
  const typeId = one(params["tip"]).slice(0, 40);
  const q = one(params["q"]).slice(0, 120);
  const service = getPortfolioService();
  const [rows, types] = await Promise.all([
    service.list(subject, { ...(typeId && { typeId }), ...(q && { q }) }),
    service.listTypes(subject),
  ]);
  // miniaturile se cer în pachete, cât primește biblioteca dintr-o dată
  const covers = rows.map((row) => row.coverMediaId);
  const thumbs: Record<string, string> = {};
  for (let at = 0; at < covers.length; at += 60) {
    Object.assign(thumbs, await mediaThumbs(subject, covers.slice(at, at + 60)));
  }
  const canWrite = can(subject, "content.write");
  const filtered = typeId !== "" || q !== "";
  const canOrder = canWrite && !filtered;
  const newLink = (
    <Link href={`${BASE}/nou`} className={buttonVariants()}>
      {m.newWork}
    </Link>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.title}
        count={rows.length}
        description={m.description}
        notes={canWrite ? [] : [m.readOnly]}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Link href={`${BASE}/tipuri`} className={buttonVariants({ variant: "outline" })}>
          {m.types}
        </Link>
        {canWrite && (rows.length > 0 || filtered) ? newLink : null}
      </div>
      <form action={BASE}>
        <FilterBar
          count={typeId ? 1 : 0}
          search={
            <>
              <Label htmlFor="work-filter-q">{m.filters.search}</Label>
              <Input
                id="work-filter-q"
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
              {m.filters.submit}
            </Button>
          }
          reset={
            filtered ? (
              <Link href={BASE} className={buttonVariants({ variant: "ghost" })}>
                {m.filters.reset}
              </Link>
            ) : null
          }
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="work-filter-type">{m.filters.type}</Label>
            <Select id="work-filter-type" name="tip" defaultValue={typeId}>
              <option value="">{m.filters.all}</option>
              {types.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </Select>
          </div>
        </FilterBar>
      </form>
      {canWrite && rows.length > 1 ? (
        <p className="text-label text-ink-secondary">{filtered ? m.orderFiltered : m.orderHelp}</p>
      ) : null}
      {rows.length === 0 ? (
        filtered ? (
          <p className="text-body text-ink-secondary">{m.empty.filtered}</p>
        ) : (
          <EmptyState
            title={m.empty.title}
            description={m.empty.description}
            {...(canWrite && { action: newLink })}
          />
        )
      ) : (
        <Table stacked="rows" aria-label={m.listLabel}>
          <THead>
            <Tr>
              <Th>{m.columns.title}</Th>
              <Th>{m.columns.status}</Th>
              <Th priority="secondary">{m.columns.type}</Th>
              <Th priority="secondary">{m.columns.locality}</Th>
              {canOrder ? <Th numeric>{m.columns.order}</Th> : null}
            </Tr>
          </THead>
          <TBody>
            {rows.map((row, index) => (
              <Tr key={row.id} data-work-row={row.title}>
                <RowHeader stack="title">
                  <Link
                    href={`${BASE}/${row.id}`}
                    className="flex items-center gap-3 rounded font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    {row.coverMediaId && thumbs[row.coverMediaId] ? (
                      // eslint-disable-next-line @next/next/no-img-element -- miniatură din biblioteca media, deja redimensionată
                      <img
                        src={thumbs[row.coverMediaId]}
                        alt=""
                        className="size-12 shrink-0 rounded-md bg-surface-subtle object-cover"
                      />
                    ) : null}
                    <span className="min-w-0 break-words">{row.title}</span>
                  </Link>
                </RowHeader>
                <Td stack="badge">
                  <Badge
                    variant={row.status === "published" ? "success" : "neutral"}
                    data-work-status
                  >
                    {m.status[row.status]}
                  </Badge>
                </Td>
                <Td priority="secondary" stack="meta">
                  {row.typeName ?? m.noType}
                </Td>
                <Td priority="secondary">{row.locality ?? ""}</Td>
                {canOrder ? (
                  <Td stack="end" className="relative z-10" data-cell="actions">
                    <MoveWorkButtons
                      id={row.id}
                      title={row.title}
                      first={index === 0}
                      last={index === rows.length - 1}
                    />
                  </Td>
                ) : null}
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
