import type { Metadata } from "next";
import Link from "@/components/store-link";
import { loadEnv } from "@ecom/config";
import { applyUnsubscribe } from "@ecom/core";
import { getDb } from "@ecom/db";
import { Container } from "@ecom/ui";
import { getMessages } from "@/messages";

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
 * Dezabonarea de la cererile de recenzie (Faza 17b): linkul semnat din email, fără autentificare. Deschiderea linkului ÎNSĂȘI face
 * dezabonarea (o singură apăsare) și pagina o confirmă; efectul e idempotent. Un jeton alterat, expirat sau pentru o cerere
 * inexistentă dă același mesaj: pagina nu spune nimic despre vreun client. Dezabonarea rămâne ÎNTOTDEAUNA funcțională, indiferent de
 * flag-ul `reviews` (decizia utilizatorului, 2026-12-09): doar cererile în sine nu pleacă cu funcția oprită.
 */
export default async function UnsubscribeReviewsPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const outcome = await applyUnsubscribe(
    getDb(),
    loadEnv().APP_KEY,
    token.slice(0, 200),
    new Date(),
  );
  const done = outcome === "done";
  return (
    <Container className="flex max-w-2xl flex-col gap-4 py-12" data-review-unsubscribe={outcome}>
      <h1 className="heading-display text-3xl">{done ? m.done : m.invalid}</h1>
      <p className="text-ink-secondary">{done ? m.doneHelp : m.invalidHelp}</p>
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
