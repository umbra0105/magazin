import type { Metadata } from "next";
import Link from "@/components/store-link";
import { loadEnv } from "@ecom/config";
import { verifyNewsletterUnsubscribeToken } from "@ecom/core";
import { Container, StoreButton } from "@ecom/ui";
import { getMessages } from "@/messages";
import { unsubscribeNewsletterAction } from "../actions";

const m = getMessages().newsletter;

export function generateMetadata(): Metadata {
  return {
    title: m.unsubscribe.title,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}
export const dynamic = "force-dynamic";

/**
 * Pagina linkului de dezabonare din email (Faza 17c): ARATĂ butonul, iar dezabonarea se face la apăsare (POST). Merge ÎNTOTDEAUNA,
 * cu orice flag oprit. Un jeton cu semnătura greșită arată direct «linkul nu mai e valid» (verificarea e doar a semnăturii: nu
 * spune nimic despre vreun abonat). Explică separat că cererile de recenzie sunt altceva.
 */
export default async function UnsubscribeNewsletterPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const valid = verifyNewsletterUnsubscribeToken(loadEnv().APP_KEY, token.slice(0, 200)).ok;
  if (!valid) {
    const invalid = m.result.dezabonare.invalid;
    return (
      <Container
        className="flex max-w-2xl flex-col gap-4 py-12"
        data-newsletter-unsubscribe="invalid"
      >
        <h1 className="heading-display text-3xl">{invalid.title}</h1>
        <p className="text-ink-secondary">{invalid.help}</p>
        <Link href="/" className="underline underline-offset-2 hover:no-underline">
          {m.result.toShop}
        </Link>
      </Container>
    );
  }
  return (
    <Container className="flex max-w-2xl flex-col gap-4 py-12" data-newsletter-unsubscribe="ready">
      <h1 className="heading-display text-3xl">{m.unsubscribe.title}</h1>
      <p className="text-ink-secondary">{m.unsubscribe.help}</p>
      <form action={unsubscribeNewsletterAction}>
        <input type="hidden" name="token" value={token.slice(0, 200)} />
        <StoreButton type="submit">{m.unsubscribe.button}</StoreButton>
      </form>
      <p className="text-sm text-ink-secondary">{m.unsubscribe.reviewsNote}</p>
      <Link
        href="/cont/recenzii"
        className="text-sm underline underline-offset-2 hover:no-underline"
      >
        {m.unsubscribe.toReviews}
      </Link>
    </Container>
  );
}
