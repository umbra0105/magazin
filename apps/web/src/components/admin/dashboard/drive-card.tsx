import { isDriveProblem, type DriveStatus } from "@ecom/core";
import { Badge } from "@ecom/ui";
import { formatDateTime } from "@/lib/format-date";
import { getMessages } from "@/messages";

const m = getMessages().admin.dashboard.drive;

/**
 * Copia din Google Drive în Panou (mini-faza `copii-si-email`): cardul apare DOAR când e o problemă (eșec, întârziere sau
 * cont aproape plin); starea bună e un rând din «Starea magazinului». Starea e scrisă în cuvinte, nu doar în culoare.
 */
export function DriveCard({
  status,
  locale,
  timeZone,
}: {
  status: DriveStatus;
  locale: string;
  timeZone: string;
}) {
  if (!isDriveProblem(status.health)) return null;
  return (
    <section
      id="copie-drive"
      aria-labelledby="drive-heading"
      data-drive={status.health}
      className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="drive-heading" className="text-section">
          {m.heading}
        </h2>
        <Badge variant={status.health === "space_low" ? "warning" : "danger"} dot>
          {m.status[status.health]}
        </Badge>
      </div>
      <div role="alert" className="flex flex-col gap-1 text-body">
        <p>{m.explanation[status.health]}</p>
        <p data-drive-last>
          {status.lastSuccessAt
            ? m.lastSuccess(formatDateTime(status.lastSuccessAt, locale, timeZone))
            : m.never}
        </p>
        <p className="text-ink-secondary">{m.action}</p>
      </div>
    </section>
  );
}
