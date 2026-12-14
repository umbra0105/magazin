import type { Metadata } from "next";
import Link from "@/components/store-link";
import { notFound } from "next/navigation";
import { Container } from "@ecom/ui";
import { getMessages } from "@/messages";

const m = getMessages().newsletter.result;

export const metadata: Metadata = {
  title: "Newsletter",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

type Action = "confirmare" | "dezabonare";

const isKnown = (action: string, state: string): boolean =>
  (action === "confirmare" && Object.hasOwn(m.confirmare, state)) ||
  (action === "dezabonare" && Object.hasOwn(m.dezabonare, state));

/**
 * Rezultatul confirmării sau al dezabonării (Faza 17c). Pagina nu are efect: doar afișează un text după o valoare cunoscută din
 * adresă (orice altceva dă 404). Nu depinde de niciun flag: dezabonarea trebuie să arate mereu un răspuns.
 */
export default async function NewsletterResultPage({
  searchParams,
}: {
  searchParams: Promise<{ a?: string; s?: string }>;
}) {
  const { a = "", s = "" } = await searchParams;
  if (!isKnown(a, s)) notFound();
  const texts =
    (a as Action) === "confirmare"
      ? m.confirmare[s as keyof typeof m.confirmare]
      : m.dezabonare[s as keyof typeof m.dezabonare];
  return (
    <Container className="flex max-w-2xl flex-col gap-4 py-12" data-newsletter-result={`${a}:${s}`}>
      <h1 className="heading-display text-3xl">{texts.title}</h1>
      <p className="text-ink-secondary">{texts.help}</p>
      <Link href="/" className="underline underline-offset-2 hover:no-underline">
        {m.toShop}
      </Link>
    </Container>
  );
}
