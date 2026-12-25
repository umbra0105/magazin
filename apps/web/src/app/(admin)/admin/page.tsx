import type { Metadata } from "next";
import { can, dashboardIndicators, isBackupProblem, readBackupStatus } from "@ecom/core";
import { getDb } from "@ecom/db";
import { BackupCard } from "@/components/admin/dashboard/backup-card";
import { IndicatorCards } from "@/components/admin/dashboard/indicator-cards";
import { OnboardingCard } from "@/components/admin/dashboard/onboarding-card";
import { StockAlertCards } from "@/components/admin/dashboard/stock-alert-cards";
import { requireAdmin } from "@/lib/admin-page";
import { getStockOverviewService } from "@/lib/inventory";
import { formatMoney } from "@/lib/money-input";
import { loadOnboarding } from "@/lib/onboarding";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.dashboard;

export const metadata: Metadata = { title: m.title };

/** Alertele de stoc: doar cu `inventory.read` (fără el nici nu se citește stocul); fără depozit nu se arată nimic. */
async function loadStockAlerts(subject: Awaited<ReturnType<typeof requireAdmin>>) {
  if (!can(subject, "inventory.read")) return null;
  try {
    return await getStockOverviewService().alerts(subject);
  } catch (error) {
    if ((error as { code?: string } | null)?.code === "STOCK_NO_WAREHOUSE") return null;
    throw error;
  }
}

export default async function AdminHomePage() {
  const subject = await requireAdmin();
  const settings = getSettings();
  const [regional, shipping] = await Promise.all([
    settings.getGroup("regional"),
    settings.getGroup("shipping"),
  ]);
  const [backup, onboarding, alerts, indicators] = await Promise.all([
    // cine primește avertismentul (inventory.write) îl și vede
    can(subject, "inventory.write") ? readBackupStatus(getDb(), new Date()) : null,
    loadOnboarding(subject),
    loadStockAlerts(subject),
    dashboardIndicators(getDb(), subject, {
      now: new Date(),
      timeZone: regional.timezone,
      late: {
        timeZone: regional.timezone,
        nonWorkingDates: regional.nonWorkingDates,
        lateAfterWorkdays: shipping.lateAfterWorkdays,
      },
    }),
  ]);
  const backupCard = backup && (
    <BackupCard status={backup} locale={regional.locale} timeZone={regional.timezone} />
  );
  // o problemă cu copia stă prima; starea bună, la urmă
  const backupFirst = backup !== null && isBackupProblem(backup.health);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-title">{m.title}</h1>
      {backupFirst && backupCard}
      {onboarding && <OnboardingCard view={onboarding} />}
      <IndicatorCards
        indicators={indicators}
        money={(minor) => formatMoney(minor, regional.currency, regional.locale)}
        locale={regional.locale}
      />
      {alerts && <StockAlertCards alerts={alerts} />}
      {!backupFirst && backupCard}
    </div>
  );
}
