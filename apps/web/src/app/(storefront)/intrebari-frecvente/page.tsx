import type { Metadata } from "next";
import { loadEnv } from "@ecom/config";
import { Container } from "@ecom/ui";
import { RichTextView } from "@/components/rich-text/rich-text";
import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { FaqAccordion } from "@/components/storefront/faq-accordion";
import { JsonLdScript } from "@/components/storefront/json-ld";
import { renderBlockHtml } from "@/lib/block-rich-text";
import { faqEnabled, getPublicFaq } from "@/lib/faq";
import { requireFeature } from "@/lib/features";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { breadcrumbList, faqLd } from "@/lib/structured-data";
import { FAQ_PATH } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const m = getMessages().storefront.faq;
const crumbs = getMessages().storefront.catalog.breadcrumbs;

// flag-ul se verifică la fiecare cerere; întrebările vin din cache-ul lor
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  if (!(await faqEnabled())) return {};
  const { storeName } = await getStorefrontChrome();
  return {
    title: m.title,
    description: m.description(storeName),
    alternates: { canonical: FAQ_PATH },
  };
}

export default async function FaqPage() {
  await requireFeature("faq");
  const groups = await Promise.all(
    (await getPublicFaq()).map(async (group) => ({
      ...group,
      items: await Promise.all(
        group.items.map(async (item) => ({ ...item, html: await renderBlockHtml(item.answer) })),
      ),
    })),
  );
  const questions = groups.flatMap((group) => group.items);
  // cu o singură grupă fără categorie nu e nimic de grupat: întrebările stau direct sub titlul paginii
  const headed = groups.some((group) => group.name !== null);
  const base = loadEnv().APP_URL;
  const trail = [{ name: crumbs.home, href: "/" }];
  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      <JsonLdScript
        data={[
          ...(questions.length > 0
            ? [faqLd(questions.map((q) => ({ question: q.question, answerHtml: q.html })))]
            : []),
          breadcrumbList(base, [...trail, { name: m.title, href: FAQ_PATH }]),
        ]}
      />
      <Breadcrumbs items={trail} current={m.title} />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
        <h1 className="heading-display text-headline text-balance">{m.title}</h1>
        {questions.length === 0 ? <p className="text-ink-secondary">{m.empty}</p> : null}
        {groups.map((group) => {
          const items = group.items.map((item) => ({
            id: item.id,
            question: item.question,
            answer: <RichTextView html={item.html} />,
          }));
          return (
            <section key={group.id ?? "none"} className="flex flex-col gap-3">
              {headed ? <h2 className="heading-display text-xl">{group.name ?? m.other}</h2> : null}
              <FaqAccordion items={items} level={headed ? 3 : 2} />
            </section>
          );
        })}
      </div>
    </Container>
  );
}
