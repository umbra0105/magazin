import Link from "next/link";
import { ChevronRight, CloudUpload, DatabaseBackup, ListChecks, RefreshCw } from "lucide-react";
import {
  isBackupProblem,
  isDriveProblem,
  type BackupStatus,
  type DriveStatus,
  type OnboardingView,
  type StockAlerts,
} from "@ecom/core";
import { Badge } from "@ecom/ui";
import { formatDateTime } from "@/lib/format-date";
import { alertCardsView } from "@/lib/stock-alerts";
import { badgeVariant } from "@/lib/stock-view";
import { getMessages } from "@/messages";
import { HomeSection } from "./home-section";

const all = getMessages().admin.dashboard;
const m = all.shop;

const ROW =
  "flex min-h-11 items-center gap-3 py-2 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

const BACKUP_TONE = {
  ok: "success",
  pending: "neutral",
  off: "warning",
  failed: "danger",
  overdue: "danger",
} as const;

const DRIVE_TONE = {
  ok: "success",
  pending: "neutral",
  failed: "danger",
  overdue: "danger",
  space_low: "warning",
} as const;

/**
 * «Starea magazinului»: sincronizarea Oblio (cu `inventory.read`), copia de siguranță (cu `inventory.write`; când are o
 * problemă, avertismentul întreg stă sus, aici doar starea), la fel copia din Google Drive dacă e pornită, și «Primii
 * pași», care duce la lista de sub carduri. Starea e scrisă în cuvinte, nu doar în culoare.
 */
export function ShopCard({
  alerts,
  backup,
  drive = null,
  onboarding,
  locale,
  timeZone,
  className,
}: {
  alerts: Pick<StockAlerts, "lowStock" | "freshness"> | null;
  backup: BackupStatus | null;
  drive?: DriveStatus | null;
  onboarding: OnboardingView | null;
  locale: string;
  timeZone: string;
  className?: string;
}) {
  const sync = alerts ? alertCardsView(alerts).snapshot : null;
  const health = backup && backup.health !== "not_configured" ? backup.health : null;
  const problem = health !== null && isBackupProblem(health);
  const driveHealth = drive && drive.health !== "not_configured" ? drive.health : null;
  const driveProblem = driveHealth !== null && isDriveProblem(driveHealth);
  const required = onboarding?.show ? onboarding.steps.filter((step) => step.required) : [];
  const done = required.filter((step) => step.status === "done").length;
  const steps = onboarding?.show ?? false;
  if (!sync && !health && !driveHealth && !steps) return null;
  const attention = problem || driveProblem || sync?.status === "stale" || sync?.status === "never";
  return (
    <HomeSection
      title={m.heading}
      summary={[
        sync || health || driveHealth ? (attention ? all.summary.attention : all.summary.fine) : "",
        steps ? all.summary.steps(done, required.length) : "",
      ]
        .filter(Boolean)
        .join(" · ")}
      collapsible
      className={className}
      data={{ "data-shop": "" }}
    >
      <ul className="flex flex-col divide-y divide-line-subtle">
        {sync && (
          <li>
            <Link
              href={sync.href}
              data-alert="snapshot"
              data-status={sync.status}
              data-tone={sync.tone}
              className={`${ROW} rounded hover:bg-surface-hover`}
            >
              <RefreshCw aria-hidden="true" className="size-4 shrink-0 text-ink-secondary" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span>{all.stock.snapshot.title}</span>
                <span className="text-label text-ink-secondary">{sync.text}</span>
              </span>
              <Badge variant={badgeVariant(sync.tone)} dot>
                {sync.label}
              </Badge>
              <span className="sr-only">{all.stock.snapshot.action}</span>
            </Link>
          </li>
        )}
        {health && backup && (
          <li
            className={ROW}
            // fără problemă, rândul e și ținta linkului din notificarea despre copie
            {...(problem ? {} : { id: "copie-de-siguranta", "data-backup": health })}
          >
            <DatabaseBackup aria-hidden="true" className="size-4 shrink-0 text-ink-secondary" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span>{m.backup}</span>
              <span className="text-label text-ink-secondary" data-backup-row>
                {backup.lastSuccessAt
                  ? all.backup.lastSuccess(formatDateTime(backup.lastSuccessAt, locale, timeZone))
                  : all.backup.never}
              </span>
            </span>
            <Badge variant={BACKUP_TONE[health]} dot>
              {all.backup.status[health]}
            </Badge>
          </li>
        )}
        {driveHealth && drive && (
          <li
            className={ROW}
            // fără problemă, rândul e și ținta linkului din notificare (cu problemă, cardul de sus)
            {...(driveProblem ? {} : { id: "copie-drive", "data-drive": driveHealth })}
          >
            <CloudUpload aria-hidden="true" className="size-4 shrink-0 text-ink-secondary" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span>{m.drive}</span>
              <span className="text-label text-ink-secondary" data-drive-row>
                {drive.lastSuccessAt
                  ? all.drive.lastSuccess(formatDateTime(drive.lastSuccessAt, locale, timeZone))
                  : all.drive.never}
              </span>
            </span>
            <Badge variant={DRIVE_TONE[driveHealth]} dot>
              {all.drive.status[driveHealth]}
            </Badge>
          </li>
        )}
        {steps && (
          <li>
            <a href="#primii-pasi" className={`${ROW} rounded hover:bg-surface-hover`}>
              <ListChecks aria-hidden="true" className="size-4 shrink-0 text-ink-secondary" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span>{m.steps}</span>
                <span className="text-label text-ink-secondary">
                  {m.stepsProgress(done, required.length)}
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-secondary" />
            </a>
          </li>
        )}
      </ul>
    </HomeSection>
  );
}
