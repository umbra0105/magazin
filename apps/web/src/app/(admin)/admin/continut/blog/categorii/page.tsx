import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@ecom/core";
import { buttonVariants } from "@ecom/ui";
import { CategoryManager } from "@/components/admin/blog/category-manager";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getBlogService } from "@/lib/cms-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.blog;

export const metadata: Metadata = { title: m.categoriesTitle };
export const dynamic = "force-dynamic";

/** Categoriile blogului. Cere `content.read` și flag-ul `blog`. */
export default async function BlogCategoriesPage() {
  const subject = await requireAdmin({ permission: "content.read", feature: "blog" });
  const rows = await getBlogService().listCategories(subject);
  const canWrite = can(subject, "content.write");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.categoriesTitle}
        count={rows.length}
        description={m.categoriesDescription}
        notes={canWrite ? [] : [m.readOnly]}
      />
      <Link
        href="/admin/continut/blog"
        className={`${buttonVariants({ variant: "outline" })} w-fit`}
      >
        {m.backToPosts}
      </Link>
      <CategoryManager rows={rows} canWrite={canWrite} />
    </div>
  );
}
