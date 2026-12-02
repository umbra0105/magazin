import type { Metadata } from "next";
import { NewPostForm } from "@/components/admin/blog/new-post-form";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getMessages } from "@/messages";

const m = getMessages().admin.blog.create;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

export default async function NewBlogPostPage() {
  await requireAdmin({ permission: "content.write", feature: "blog" });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} />
      <NewPostForm />
    </div>
  );
}
