import type { Metadata } from "next";
import {
  can,
  dashboardIndicators,
  isBackupProblem,
  readBackupStatus,
  readDriveStatus,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { cn } from "@ecom/ui";
import { BackupCard } from "@/components/admin/dashboard/backup-card";
import { DriveCard } from "@/components/admin/dashboard/drive-card";
import { OnboardingCard } from "@/components/admin/dashboard/onboarding-card";
import { SalesCard } from "@/components/admin/dashboard/sales-card";
import { ShopCard } from "@/components/admin/dashboard/shop-card";
import { StockCard } from "@/components/admin/dashboard/stock-card";
import { TodoCard } from "@/components/admin/dashboard/todo-card";
import { WatchCard } from "@/components/admin/dashboard/watch-card";
import { requireAdmin } from "@/lib/admin-page";
import { getStockOverviewService } from "@/lib/inventory";
import { formatMoney } from "@/lib/money-input";
import { loadOnboarding } from "@/lib/onboarding";
import { getFeatureFlags, getSettings } from "@/lib/services";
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

/**
 * «Acasă» (mini-faza `admin-panou-comenzi`, docs/17 §4): vânzările pe 30 de zile, «De rezolvat acum», stocul, ce e de urmărit,
 * starea magazinului și «Primii pași». Fiecare card arată doar ce are voie utilizatorul; pe telefon «De rezolvat» stă primul.
 */
export default async function AdminHomePage() {
  const subject = await requireAdmin();
  const settings = getSettings();
  const [regional, shipping] = await Promise.all([
    settings.getGroup("regional"),
    settings.getGroup("shipping"),
  ]);
  const now = new Date();
  const [backup, drive, onboarding, alerts, indicators] = await Promise.all([
    // cine primește avertismentul (inventory.write) îl și vede
    can(subject, "inventory.write") ? readBackupStatus(getDb(), now) : null,
    can(subject, "inventory.write") ? readDriveStatus(getDb(), now) : null,
    loadOnboarding(subject),
    loadStockAlerts(subject),
    getFeatureFlags()
      .isEnabled("reviews")
      .then((reviews) =>
        dashboardIndicators(getDb(), subject, {
          now,
          timeZone: regional.timezone,
          late: {
            timeZone: regional.timezone,
            nonWorkingDates: regional.nonWorkingDates,
            lateAfterWorkdays: shipping.lateAfterWorkdays,
          },
          features: { reviews },
        }),
      ),
  ]);
  const money = (minor: number) => formatMoney(minor, regional.currency, regional.locale);
  // o problemă cu copia stă prima, întreagă; starea bună e un rând din «Starea magazinului»
  const problem = backup !== null && isBackupProblem(backup.health);
  const date = new Intl.DateTimeFormat(regional.locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: regional.timezone,
  }).format(now);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col max-md:flex-row max-md:items-baseline max-md:justify-between max-md:gap-3">
        <p className="order-1 text-label text-ink-secondary first-letter:uppercase max-md:order-2">
          {date}
        </p>
        <h1 className="order-2 text-title max-md:order-1">{m.title}</h1>
      </div>
      {problem && backup && (
        <BackupCard status={backup} locale={regional.locale} timeZone={regional.timezone} />
      )}
      {drive && <DriveCard status={drive} locale={regional.locale} timeZone={regional.timezone} />}
      <div className="grid items-start gap-4 lg:grid-cols-3" data-dashboard-indicators>
        <SalesCard
          indicators={indicators}
          money={money}
          locale={regional.locale}
          className="max-md:order-2 lg:col-span-2 lg:self-stretch"
        />
        <TodoCard
          indicators={indicators}
          money={money}
          locale={regional.locale}
          timeZone={regional.timezone}
          now={now}
          className={cn("max-md:order-1 lg:self-stretch", !indicators.sales30 && "lg:col-span-3")}
        />
        <div className="grid gap-4 max-md:order-3 lg:col-span-3 lg:auto-cols-fr lg:grid-flow-col">
          {alerts && <StockCard alerts={alerts} />}
          <WatchCard indicators={indicators} locale={regional.locale} />
          <ShopCard
            alerts={alerts}
            backup={backup}
            drive={drive}
            onboarding={onboarding}
            locale={regional.locale}
            timeZone={regional.timezone}
          />
        </div>
      </div>
      {onboarding && (
        <div id="primii-pasi" className="scroll-mt-20">
          <OnboardingCard view={onboarding} />
        </div>
      )}
    </div>
  );
}
