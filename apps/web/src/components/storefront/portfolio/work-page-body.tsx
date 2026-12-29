import type { PublicPhoto, PublicWork, PublicWorkCard, StorefrontTheme } from "@ecom/core";
import type { ReactNode } from "react";
import { Container, StoreCard, storeButtonVariants } from "@ecom/ui";
import Link from "@/components/store-link";
import { RichTextView } from "@/components/rich-text/rich-text";
import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { renderBlogHtml } from "@/lib/blog-rich-text";
import { PORTFOLIO_PATH, portfolioContactHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";
import { THEME_FRAMES } from "@/themes/frames";
import { WorkCards, workKicker } from "./work-cards";
import { WorkPhoto } from "./work-photo";

const m = getMessages().storefront.portfolio;
const crumbs = getMessages().storefront.catalog.breadcrumbs;

/** Coloana de text a paginii, aceeași ca la articole. */
const TEXT = "mx-auto flex w-full max-w-3xl flex-col gap-4";
const H2 = "heading-display text-subhead text-balance";
const textLink =
  "w-fit rounded-sm underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

function Frame({ photo, sizes, priority }: { photo: PublicPhoto; sizes: string; priority?: true }) {
  return (
    <div className="overflow-hidden rounded-card bg-media">
      <WorkPhoto photo={photo} sizes={sizes} {...(priority && { priority })} />
    </div>
  );
}

/**
 * Corpul paginii unei lucrări, comun paginii publice și previzualizării. Apare numai ce e completat. Textele bogate trec
 * din nou prin curățare (`renderBlogHtml`, aceleași reguli ca la scriere) și se afișează doar prin `RichTextView`.
 */
export async function workPageBody(
  work: PublicWork,
  others: readonly PublicWorkCard[],
  /** Titlul paginii (`h1`): îl pune pagina, ca la restul vitrinei. */
  heading: ReactNode,
  theme: StorefrontTheme = "default",
) {
  // o temă de aspect are pagina ei, cu titlul în capul cu fotografie
  const themed = THEME_FRAMES[theme]?.workPage;
  if (themed) return themed(work, others);
  const [clientRequest, suitedFor, costFactors, maintenance] = await Promise.all(
    [work.clientRequest, work.suitedFor, work.costFactors, work.maintenance].map((value) =>
      renderBlogHtml(value),
    ),
  );
  const advice = [
    { key: "suitedFor", title: m.suitedFor, html: suitedFor },
    { key: "costFactors", title: m.costFactors, html: costFactors },
    { key: "maintenance", title: m.maintenance, html: maintenance },
  ].filter((entry) => Boolean(entry.html));
  const kicker = workKicker(work);
  const trail = [
    { name: crumbs.home, href: "/" },
    { name: m.title, href: PORTFOLIO_PATH },
  ];

  return (
    <Container className="flex flex-col gap-10 py-8 sm:py-12">
      <Breadcrumbs items={trail} current={work.title} />
      <article className="flex flex-col gap-10">
        <header className="mx-auto flex w-full max-w-5xl flex-col gap-4">
          {kicker ? <p className="text-sm text-ink-secondary">{kicker}</p> : null}
          {heading}
          {work.cover ? (
            <Frame photo={work.cover} sizes="(min-width: 64rem) 64rem, 100vw" priority />
          ) : null}
        </header>

        {clientRequest ? (
          <section className={TEXT} data-work-section="clientRequest">
            <h2 className={H2}>{m.clientRequest}</h2>
            <RichTextView html={clientRequest} />
          </section>
        ) : null}

        {work.steps.length > 0 ? (
          <section className={TEXT} data-work-section="steps">
            <h2 className={H2}>{m.steps}</h2>
            <ol className="flex list-none flex-col gap-4">
              {work.steps.map((step, index) => (
                <li key={index} className="flex gap-4">
                  <span
                    aria-hidden="true"
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card font-medium"
                  >
                    {index + 1}
                  </span>
                  <div className="flex min-w-0 flex-col gap-1">
                    <h3 className="font-semibold break-words">{step.title}</h3>
                    {step.text ? (
                      <p className="whitespace-pre-line break-words">{step.text}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {work.equipment.length > 0 || work.duration ? (
          <section className={TEXT} data-work-section="equipment">
            {work.equipment.length > 0 ? (
              <>
                <h2 className={H2}>{m.equipment}</h2>
                <ul className="flex list-disc flex-col gap-1 pl-5">
                  {work.equipment.map((item, index) => (
                    <li key={index} className="break-words">
                      {item}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {work.duration ? (
              <p className="break-words">
                <span className="font-semibold">{m.duration}: </span>
                {work.duration}
              </p>
            ) : null}
          </section>
        ) : null}

        {work.beforeAfter ? (
          <section
            className="mx-auto flex w-full max-w-5xl flex-col gap-4"
            data-work-section="beforeAfter"
          >
            <h2 className={H2}>{m.beforeAfter}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  [m.before, work.beforeAfter.before],
                  [m.after, work.beforeAfter.after],
                ] as const
              ).map(([label, photo]) => (
                <figure key={label} className="flex flex-col gap-2">
                  <Frame photo={photo} sizes="(min-width: 40rem) 32rem, 100vw" />
                  <figcaption className="text-sm font-medium">{label}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        ) : null}

        {work.gallery.length > 0 ? (
          <section
            className="mx-auto flex w-full max-w-5xl flex-col gap-4"
            data-work-section="gallery"
          >
            <h2 className={H2}>{m.gallery}</h2>
            <ul className="grid gap-4 sm:grid-cols-2">
              {work.gallery.map((photo, index) => (
                <li key={index}>
                  <Frame photo={photo} sizes="(min-width: 40rem) 32rem, 100vw" />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {advice.map((entry) => (
          <section key={entry.key} className={TEXT} data-work-section={entry.key}>
            <h2 className={H2}>{entry.title}</h2>
            <RichTextView html={entry.html} />
          </section>
        ))}

        {work.faq.length > 0 ? (
          <section className={TEXT} data-work-section="faq">
            <h2 className={H2}>{m.faq}</h2>
            <div className="flex flex-col gap-2">
              {work.faq.map((item, index) => (
                <details key={index} className="rounded-card bg-card px-5 py-1">
                  <summary className="min-h-11 cursor-pointer py-2 font-medium break-words focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                    {item.question}
                  </summary>
                  <p className="pb-3 whitespace-pre-line break-words">{item.answer}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}
      </article>

      <StoreCard className="mx-auto flex w-full max-w-3xl flex-col items-start gap-3 p-6">
        <h2 className={H2}>{m.ctaTitle}</h2>
        {work.ctaText ? <p className="whitespace-pre-line break-words">{work.ctaText}</p> : null}
        <Link href={portfolioContactHref(work.slug)} className={storeButtonVariants()}>
          {m.cta}
        </Link>
        {work.servicePage ? (
          <Link href={`/${work.servicePage.slug}`} className={textLink}>
            {m.servicePage(work.servicePage.title)}
          </Link>
        ) : null}
      </StoreCard>

      {others.length > 0 ? (
        <section className="flex flex-col gap-4" data-work-section="others">
          <h2 className={H2}>{m.others}</h2>
          <WorkCards works={others} headingLevel={3} />
          <Link href={PORTFOLIO_PATH} className={textLink}>
            {m.allWorks}
          </Link>
        </section>
      ) : null}
    </Container>
  );
}
