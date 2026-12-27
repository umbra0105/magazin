import type { PublicPhoto, PublicWork, PublicWorkCard } from "@ecom/core";
import { CompareSlider } from "@/components/blocks/compare-slider";
import { Section } from "@/components/blocks/section-parts";
import { WorkCard } from "@/components/blocks/work-card";
import Link from "@/components/store-link";
import { RichTextView } from "@/components/rich-text/rich-text";
import { WorkPhoto } from "@/components/storefront/portfolio/work-photo";
import { workKicker } from "@/components/storefront/portfolio/work-cards";
import { renderBlogHtml } from "@/lib/blog-rich-text";
import { PORTFOLIO_PATH, portfolioContactHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";
import { getStoreMessages } from "@/messages/store";
import { StonePageHero } from "./page-hero";

const m = getMessages().storefront.portfolio;
const home = getMessages().storefront.catalog.breadcrumbs.home;
const s = getStoreMessages().storefront.sections;

function Photo({ photo, sizes }: { photo: PublicPhoto; sizes: string }) {
  return (
    <span className="sec-photo">
      <WorkPhoto photo={photo} sizes={sizes} className="h-full w-full object-cover" />
    </span>
  );
}

/**
 * Pagina unei lucrări în tema «Piatră și apă»: aceleași date ca pagina obișnuită, în secțiunile temei. Apare numai ce e
 * completat; textele bogate trec din nou prin curățare (`renderBlogHtml`) și se afișează doar prin `RichTextView`.
 */
export async function StoneWorkPage({
  work,
  others,
}: {
  work: PublicWork;
  others: readonly PublicWorkCard[];
}) {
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
  const trail = [
    { name: home, href: "/" },
    { name: m.title, href: PORTFOLIO_PATH },
  ];

  return (
    <>
      <StonePageHero
        photo={work.cover ? <WorkPhoto photo={work.cover} sizes="100vw" priority /> : null}
        trail={trail}
        title={work.title}
        kicker={workKicker(work) || undefined}
      />
      <article>
        {clientRequest ? (
          <div data-work-section="clientRequest">
            <Section name="intro">
              <div className="sec-head">
                <h2 className="sec-kicker">{m.clientRequest}</h2>
                <div className="sec-lead">
                  <RichTextView html={clientRequest} />
                </div>
              </div>
            </Section>
          </div>
        ) : null}

        {work.steps.length > 0 ? (
          <div data-work-section="steps">
            <Section name="steps">
              <div className="sec-column">
                <h2 className="sec-title">{m.steps}</h2>
              </div>
              <ol className="sec-steps">
                {work.steps.map((step, index) => (
                  <li key={index}>
                    <h3 className="sec-subtitle">{step.title}</h3>
                    {step.text ? <p className="sec-text">{step.text}</p> : null}
                  </li>
                ))}
              </ol>
            </Section>
          </div>
        ) : null}

        {work.equipment.length > 0 || work.duration ? (
          <div data-work-section="equipment">
            <Section name="points" tone="tinted">
              <div className="sec-head">
                {work.equipment.length > 0 ? <h2 className="sec-title">{m.equipment}</h2> : null}
              </div>
              <div>
                {work.equipment.length > 0 ? (
                  <ul className="sec-checks">
                    {work.equipment.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                ) : null}
                {work.duration ? (
                  <div className="sec-after">
                    <h3 className="sec-point">{m.duration}</h3>
                    <p className="sec-text">{work.duration}</p>
                  </div>
                ) : null}
              </div>
            </Section>
          </div>
        ) : null}

        {work.beforeAfter ? (
          <div data-work-section="beforeAfter">
            <Section name="compare">
              <h2 className="sec-title">{m.beforeAfter}</h2>
              <CompareSlider
                before={<WorkPhoto photo={work.beforeAfter.before} sizes="100vw" />}
                after={<WorkPhoto photo={work.beforeAfter.after} sizes="100vw" />}
                beforeLabel={m.before}
                afterLabel={m.after}
                sliderLabel={s.compare}
              />
            </Section>
          </div>
        ) : null}

        {work.gallery.length > 0 ? (
          <div data-work-section="gallery">
            <Section name="photos" layout="offset">
              <h2 className="sec-title">{m.gallery}</h2>
              <ul className="sec-gallery">
                {work.gallery.map((photo, index) => (
                  <li key={index}>
                    <Photo photo={photo} sizes="(min-width: 56rem) 40rem, 50vw" />
                  </li>
                ))}
              </ul>
            </Section>
          </div>
        ) : null}

        {advice.length > 0 ? (
          <Section name="advice">
            {advice.map((entry) => (
              <div key={entry.key} data-work-section={entry.key}>
                <h2 className="sec-subtitle">{entry.title}</h2>
                <div className="sec-text">
                  <RichTextView html={entry.html} />
                </div>
              </div>
            ))}
          </Section>
        ) : null}

        {work.faq.length > 0 ? (
          <div data-work-section="faq">
            <Section name="questions" tone="tinted">
              <h2 className="sec-title">{m.faq}</h2>
              <div className="sec-questions">
                {work.faq.map((item, index) => (
                  <details key={index}>
                    <summary>{item.question}</summary>
                    <p className="sec-text">{item.answer}</p>
                  </details>
                ))}
              </div>
            </Section>
          </div>
        ) : null}
      </article>

      <Section name="cta" effect="water">
        {work.cover ? (
          <span aria-hidden="true" className="sec-backdrop">
            <WorkPhoto
              photo={{ ...work.cover, alt: "" }}
              sizes="100vw"
              className="h-full w-full object-cover"
            />
          </span>
        ) : null}
        <div className="sec-column">
          <header className="sec-head">
            <h2 className="sec-title">{m.ctaTitle}</h2>
            {work.ctaText ? <p className="sec-text">{work.ctaText}</p> : null}
          </header>
          <div className="sec-actions">
            <Link href={portfolioContactHref(work.slug)} className="sec-button">
              <span>{m.cta}</span>
            </Link>
          </div>
          {work.servicePage ? (
            <p className="sec-related">
              <Link href={`/${work.servicePage.slug}`}>
                {m.servicePage(work.servicePage.title)}
              </Link>
            </p>
          ) : null}
        </div>
      </Section>

      {others.length > 0 ? (
        <div data-work-section="others">
          <Section name="works">
            <h2 className="sec-title">{m.others}</h2>
            <ul className="sec-grid">
              {others.map((other) => (
                <WorkCard key={other.id} work={other} />
              ))}
            </ul>
            <p className="sec-after">
              <Link href={PORTFOLIO_PATH} className="sec-more">
                {m.allWorks}
              </Link>
            </p>
          </Section>
        </div>
      ) : null}
    </>
  );
}
