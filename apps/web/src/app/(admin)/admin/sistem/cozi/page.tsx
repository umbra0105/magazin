import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { QueuePanel } from "@/components/admin/system/queue-panel";
import { requireAdmin } from "@/lib/admin-page";
import { getQueueMonitor } from "@/lib/queues";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.queues;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Panoul de cozi: `system.update`, cerută aici și din nou în serviciu. */
export default async function QueuesPage() {
  const subject = await requireAdmin({ permission: "system.update" });
  const [queues, regional] = await Promise.all([
    getQueueMonitor().overview(subject),
    getSettings().getGroup("regional"),
  ]);
  const when = new Intl.DateTimeFormat(regional.locale, {
    timeZone: regional.timezone,
    dateStyle: "short",
    timeStyle: "medium",
  });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <QueuePanel
        queues={queues.map((queue) => ({
          ...queue,
          failed: queue.failed.map((job) => ({
            ...job,
            failedAt: job.failedAt ? when.format(job.failedAt) : null,
          })),
        }))}
      />
    </div>
  );
}
