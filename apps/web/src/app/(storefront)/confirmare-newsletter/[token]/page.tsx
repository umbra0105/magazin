import type { Metadata } from "next";
import { Container, StoreButton } from "@ecom/ui";
import { requireFeature } from "@/lib/features";
import { getMessages } from "@/messages";
import { confirmNewsletterAction } from "../actions";

const m = getMessages().newsletter.confirm;

export function generateMetadata(): Metadata {
  return {
    title: m.title,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}
export const dynamic = "force-dynamic";

/**
 * Pagina linkului de confirmare din email (Faza 17c). Doar ARATĂ butonul: confirmarea se face la apăsare (POST). Cu funcția
 * `newsletter` oprită, ruta nu există (404).
 */
export default async function ConfirmNewsletterPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await requireFeature("newsletter");
  const { token } = await params;
  return (
    <Container className="flex max-w-2xl flex-col gap-4 py-12" data-newsletter-confirm-page>
      <h1 className="heading-display text-3xl">{m.title}</h1>
      <p className="text-ink-secondary">{m.help}</p>
      <form action={confirmNewsletterAction}>
        <input type="hidden" name="token" value={token.slice(0, 200)} />
        <StoreButton type="submit">{m.button}</StoreButton>
      </form>
    </Container>
  );
}
