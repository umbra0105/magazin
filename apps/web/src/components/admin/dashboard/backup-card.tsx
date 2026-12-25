import { isBackupProblem, type BackupHealth, type BackupStatus } from "@ecom/core";
import { Badge } from "@ecom/ui";
import { formatDateTime } from "@/lib/format-date";
import { getMessages } from "@/messages";

const m = getMessages().admin.dashboard.backup;

type ShownHealth = Exclude<BackupHealth, "not_configured">;

const TONE: Record<ShownHealth, "success" | "neutral" | "warning" | "danger"> = {
  ok: "success",
  pending: "neutral",
  off: "warning",
  failed: "danger",
  overdue: "danger",
};

/**
 * Copia de siguranță zilnică în Panou (mini-faza `alerta-copie`): data ultimei copii programate reușite și, când e cazul,
 * avertismentul (eșec, întârziere de peste 26 de ore sau programare oprită). Starea e scrisă în cuvinte, nu doar în culoare.
 * Fără nicio programare anunțată (PC de dezvoltare) nu se arată nimic; cine îl vede decide pagina.
 */
export function BackupCard({
  status,
  locale,
  timeZone,
}: {
  status: BackupStatus;
  locale: string;
  timeZone: string;
}) {
  if (status.health === "not_configured") return null;
  const problem = isBackupProblem(status.health);
  return (
    <section
      id="copie-de-siguranta"
      aria-labelledby="backup-heading"
      data-backup={status.health}
      className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="backup-heading" className="text-section">
          {m.heading}
        </h2>
        <Badge variant={TONE[status.health]} dot>
          {m.status[status.health]}
        </Badge>
      </div>
      <div role={problem ? "alert" : undefined} className="flex flex-col gap-1 text-body">
        {status.health !== "ok" && <p>{m.explanation[status.health]}</p>}
        <p data-backup-last>
          {status.lastSuccessAt
            ? m.lastSuccess(formatDateTime(status.lastSuccessAt, locale, timeZone))
            : m.never}
        </p>
        {problem && <p className="text-ink-secondary">{m.action}</p>}
      </div>
    </section>
  );
}
