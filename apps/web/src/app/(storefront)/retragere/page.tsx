import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { LEGAL_WITHDRAWAL_DAYS } from "@ecom/core";
import { legalPath, pluralRo } from "@ecom/shared";
import { Container } from "@ecom/ui";
import Link from "@/components/store-link";
import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { WithdrawalForm } from "@/components/storefront/withdrawal/withdrawal-form";
import { getSettings } from "@/lib/services";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { WITHDRAWAL_PATH } from "@/lib/withdrawal-path";
import { getMessages } from "@/messages";

const m = getMessages().storefront.withdrawal;
const crumbs = getMessages().storefront.catalog.breadcrumbs;

// fiecare afișare primește propria cheie de idempotență: pagina nu se servește din cache
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return {
    title: m.title,
    description: m.description,
    alternates: { canonical: WITHDRAWAL_PATH },
  };
}

/** `/retragere`: funcția de retragere din contract, fără cont. `?comanda=` doar precompletează numărul comenzii. */
export default async function WithdrawalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const order = params["comanda"];
  const orderRef = (Array.isArray(order) ? order[0] : order)?.trim().slice(0, 40) ?? "";
  const [company, returns, chrome] = await Promise.all([
    getSettings().getGroup("company"),
    getSettings().getGroup("returns"),
    getStorefrontChrome(),
  ]);
  const days = Math.max(LEGAL_WITHDRAWAL_DAYS, returns.windowDays);
  const policy = chrome.menus["footer-legal"].find((link) => link.href === legalPath("returns"));
  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      <Breadcrumbs items={[{ name: crumbs.home, href: "/" }]} current={m.title} />
      <div className="flex max-w-xl flex-col gap-6">
        <h1 className="heading-display text-headline text-balance">{m.title}</h1>
        <div className="flex flex-col gap-2 text-ink-secondary">
          <p>{m.intro}</p>
          <p>{m.window(pluralRo(days, "zi", "zile", "de zile"))}</p>
          {policy?.href ? (
            <p>
              <Link href={policy.href} className="underline underline-offset-4">
                {m.terms}
              </Link>
            </p>
          ) : null}
        </div>
        <WithdrawalForm
          orderRef={orderRef}
          clientKey={randomUUID()}
          storeEmail={company.email.trim()}
        />
      </div>
    </Container>
  );
}
