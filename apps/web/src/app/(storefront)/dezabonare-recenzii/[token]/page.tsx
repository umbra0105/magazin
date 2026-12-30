import type { Metadata } from "next";
import Link from "@/components/store-link";
import { loadEnv } from "@ecom/config";
import { verifyUnsubscribeToken } from "@ecom/core";
import { Container, StoreButton } from "@ecom/ui";
import { getMessages } from "@/messages";
import { unsubscribeReviewsAction } from "../actions";

const m = getMessages().reviews.unsubscribe;

export function generateMetadata(): Metadata {
  return {
    title: m.title,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}
// efectul depinde de jeton și de momentul cererii: niciodată din cache
export const dynamic = "force-dynamic";

/**
 * Pagina linkului de dezabonare de la cererile de recenzie (Faza 17b), semnat, fără autentificare: ARATĂ butonul, iar dezabonarea
 * se face la apăsare (POST), ca un scaner de linkuri să nu dezaboneze pe nimeni; efectul e idempotent. Un jeton alterat, expirat
 * sau pentru o cerere inexistentă dă același mesaj: pagina nu spune nimic despre vreun client. Merge ÎNTOTDEAUNA, indiferent de
 * flag-ul `reviews` (decizia utilizatorului, 2026-12-09): doar cererile în sine nu pleacă cu funcția oprită.
 */
export default async function UnsubscribeReviewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ s?: string | string[] }>;
}) {
  const { token } = await params;
  const { s } = await searchParams;
  const signed = verifyUnsubscribeToken(loadEnv().APP_KEY, token.slice(0, 200), new Date());
  const outcome = !signed.ok || s === "invalid" ? "invalid" : s === "gata" ? "done" : "ready";
  const title = outcome === "ready" ? m.title : outcome === "done" ? m.done : m.invalid;
  const help = outcome === "ready" ? m.help : outcome === "done" ? m.doneHelp : m.invalidHelp;
  return (
    <Container className="flex max-w-2xl flex-col gap-4 py-12" data-review-unsubscribe={outcome}>
      <h1 className="heading-display text-3xl">{title}</h1>
      <p className="text-ink-secondary">{help}</p>
      {outcome === "ready" ? (
        <form action={unsubscribeReviewsAction}>
          <input type="hidden" name="token" value={token.slice(0, 200)} />
          <StoreButton type="submit">{m.button}</StoreButton>
        </form>
      ) : null}
      <p className="text-sm text-ink-secondary" data-review-unsubscribe-marketing-note>
        {m.marketingNote}
      </p>
      <div className="flex flex-wrap gap-4">
        <Link href="/" className="underline underline-offset-2 hover:no-underline">
          {m.toShop}
        </Link>
        <Link href="/cont/recenzii" className="underline underline-offset-2 hover:no-underline">
          {m.toAccount}
        </Link>
        <Link
          href="/cont/date-personale"
          className="underline underline-offset-2 hover:no-underline"
        >
          {m.toPersonalData}
        </Link>
      </div>
    </Container>
  );
}
