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
import { BLOG_STATUS_VARIANT } from "@/components/admin/blog/status";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getBlogService } from "@/lib/cms-admin";
import { FilterBar } from "@/components/admin/filter-bar";
import { getMessages } from "@/messages";

const m = getMessages().admin.blog;
const BASE = "/admin/continut/blog";

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

/** Articolele blogului. Cere `content.read` și flag-ul `blog`. */
export default async function BlogPostsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "content.read", feature: "blog" });
  const params = await searchParams;
  const categoryId = one(params["categorie"]).slice(0, 40);
  const q = one(params["q"]).slice(0, 120);
  const service = getBlogService();
  const [rows, categories] = await Promise.all([
    service.list(subject, { ...(categoryId && { categoryId }), ...(q && { q }) }),
    service.listCategories(subject),
  ]);
  const canWrite = can(subject, "content.write");
  const filtered = categoryId !== "" || q !== "";
  const newLink = (
    <Link href={`${BASE}/nou`} className={buttonVariants()}>
      {m.newPost}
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
        <Link href={`${BASE}/categorii`} className={buttonVariants({ variant: "outline" })}>
          {m.categories}
        </Link>
        {canWrite && (rows.length > 0 || filtered) ? newLink : null}
      </div>
      <form action={BASE}>
        <FilterBar
          count={categoryId ? 1 : 0}
          search={
            <>
              <Label htmlFor="blog-q">{m.filters.search}</Label>
              <Input
                id="blog-q"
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
            <Label htmlFor="blog-category">{m.filters.category}</Label>
            <Select id="blog-category" name="categorie" defaultValue={categoryId}>
              <option value="">{m.filters.all}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </div>
        </FilterBar>
      </form>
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
              <Th priority="secondary">{m.columns.category}</Th>
              <Th priority="secondary">{m.columns.date}</Th>
            </Tr>
          </THead>
          <TBody>
            {rows.map((row) => (
              <Tr key={row.id} data-post-row={row.title}>
                <RowHeader stack="title">
                  <Link
                    href={`${BASE}/${row.id}`}
                    className="block break-words rounded font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    {row.title}
                  </Link>
                </RowHeader>
                <Td stack="badge">
                  <Badge variant={BLOG_STATUS_VARIANT[row.status]} data-post-status>
                    {m.status[row.status]}
                  </Badge>
                </Td>
                <Td priority="secondary">{row.categoryName ?? m.noCategory}</Td>
                <Td priority="secondary" stack="meta" className="whitespace-nowrap">
                  {row.date}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
